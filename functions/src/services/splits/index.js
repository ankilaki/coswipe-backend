const admin = require("firebase-admin");
const {
  getUser,
  checkLegallyCleared,
} = require("../users");
const {getGroup, updateGroup} = require("../groups");
const {
  getItemTransaction,
  updateItemTransactionHasBeenSplitted,
  getItem,
} = require("../items");
const {FieldValue} = require("firebase-admin/firestore");
const {PlaidClient} = require("../plaid");
const {createCharge} = require("../transfer");
const {sendNotifications} = require("../../util/notifications");
const db = admin.firestore();

const COLLECTION_NAME = "Splits";

/**
 * CREATE a split
 * @param {UUID} userId
 * @param {UUID} transactionId
 * @param {UUID} groupId
 * @param {UUID} cardId
 * @param {Array} config
 * @return {UUID} - created split Id
 */
async function createSplit(userId, transactionId, groupId, cardId, config) {
  const userData = await getUser(userId);
  const groupData = await getGroup(groupId);

  if (!groupData.active) {
    throw new Error("Group is not active.");
  }

  if (!groupData.members.includes(userId)) {
    throw new Error("User not a member of the group.");
  }

  if (groupData.onlyAdminCharges && !groupData.owner.includes(userId)) {
    throw new Error("Only Admins can charge this group.");
  }

  if (groupData.members.length < 2) {
    throw new Error("At least 2 members must be a part" +
      " of the group to split transactions.");
  }

  if (config.length < 1) {
    throw new Error("At least one members must be a part" +
      " of the split to split transactions.");
  }

  const transactionData = await getItemTransaction(
      cardId,
      transactionId,
  );

  if (transactionData.splitId) {
    throw new Error("Transaction has already been split.");
  }

  if (transactionData.amount + groupData.totalCharge > groupData.limit) {
    throw new Error("Transaction cannot be split because it" +
      " exceeds limit set for group.");
  }


  const splitAmount = parseFloat((
    transactionData.amount / (config.length + 1)
  ).toFixed(2));

  const chargees = config.map((obj) => obj.userId);

  const charges = await verifyAndSplit(
      chargees,
      {userId, ...userData},
      splitAmount,
  );

  // create split object
  const split = {
    charger: userId,
    amount: transactionData.amount,
    groupId,
    chargees: chargees,
    charges,
    transactionData,
    timestamp: Date.now(),
    type: "card",
  };

  const splitRef = await db.collection(COLLECTION_NAME).add(split);

  await updateGroup(groupId, {
    splits: FieldValue.arrayUnion(splitRef.id),
    totalCharge: FieldValue.increment(
        parseFloat(transactionData.amount.toFixed(2)),
    ),
  });

  await updateItemTransactionHasBeenSplitted(
      cardId,
      transactionId,
      splitRef.id,
  );

  await generateNotifications(
      charges,
      groupData.name,
    transactionData.merchant_name ? transactionData.merchant_name :
     transactionData.name,
  );

  return splitRef.id;
}

/**
 * READ a split's data
 * @param {UUID} splitId
 * @return {Object} - split data
 */
async function getSplit(splitId) {
  const splitRef = db.collection(COLLECTION_NAME).doc(splitId);
  const doc = await splitRef.get();
  if (!doc.exists) {
    throw new Error("Split not found.");
  } else {
    return doc.data();
  }
}

/**
 * CREATE a cash split
 * @param {UUID} userId
 * @param {UUID} groupId
 * @param {number} amount
 * @param {string} title
 * @param {Array} config
 * @return {UUID} - split Id
 */
async function createCashSplit(userId, groupId, amount, title, config) {
  const userData = await getUser(userId);
  const groupData = await getGroup(groupId);

  if (!groupData.active) {
    throw new Error("Group is not active.");
  }

  if (!groupData.members.includes(userId)) {
    throw new Error("User not a member of the group.");
  }

  if (groupData.onlyAdminCharges && !groupData.owner.includes(userId)) {
    throw new Error("Only Admins can charge this group.");
  }

  if (groupData.members.length < 2) {
    throw new Error("At least 2 members must be a part" +
      " of the group to split transactions.");
  }

  if (config.length < 1) {
    throw new Error("At least one members must be a part" +
      " of the split to split transactions.");
  }

  if (amount + groupData.totalCharge > groupData.limit) {
    throw new Error("Transaction cannot be split because it" +
      " exceeds limit set for group.");
  }


  const splitAmount = parseFloat((
    amount / (config.length + 1)
  ).toFixed(2));

  const chargees = config.map((obj) => obj.userId);

  const charges = await verifyAndSplit(
      chargees,
      {userId, ...userData},
      splitAmount,
  );

  const currentDate = new Date();
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth() + 1;
  const day = currentDate.getDate();

  const split = {
    charger: userId,
    amount: amount,
    groupId,
    chargees: chargees,
    charges,
    transactionData: {
      category: ["CASH"],
      merchant_name: title,
      name: title,
      date: `${year}-${month < 10 ? "0" : ""}` +
        `${month}-${day < 10 ? "0" : ""}${day}`,
    },
    timestamp: Date.now(),
    type: "cash",
  };

  const splitRef = await db.collection(COLLECTION_NAME).add(split);

  await updateGroup(groupId, {
    splits: FieldValue.arrayUnion(splitRef.id),
    totalCharge: FieldValue.increment(parseFloat(amount.toFixed(2))),
  });

  await generateNotifications(
      charges,
      groupData.name,
      title,
  );

  return splitRef.id;
}

// UPDATE - NOT ALLOWED CURRENTLY

// DELETE - NOT ALLOWED

/**
 * Used to make transactions for the split
 * @param {Array<String>} members
 * @param {Object} creditUserData
 * @param {Float} amount
 * @return {Array<Object>} - list of transactions that were made
 */
async function verifyAndSplit(members, creditUserData, amount) {
  const data = [];
  for (const memberId of members) {
    try {
      checkLegallyCleared(memberId);
    } catch (error) {
      throw new Error("One or more users has not accepted terms, " +
        "verified their email, added a bank account, " +
        "and/or accepted the authorization agreement",
      );
    }
    const userData = await getUser(memberId);
    if (userData.balance < amount) {
      const bankData = await getItem(userData.bank);
      const bankBalance = await PlaidClient.accountsBalanceGet({
        access_token: bankData.accessToken,
      });

      const accounts = bankBalance.data.accounts;
      let depositoryAccount = null;
      for (const account of accounts) {
        if (account.type == "depository") {
          depositoryAccount = account;
        }
      }

      if (!depositoryAccount) {
        throw new Error(
            "One or more users does not have a bank account connected.",
        );
      }


      if (depositoryAccount.balances.available < amount) {
        throw new Error("One or more users does not" +
          " have enough to cover split.");
      }
    }
    data.push({userId: memberId, ...userData});
  }

  const charges = [];
  for (const userData of data) {
    charges.push(await createCharge(creditUserData, userData, amount));
  }

  return charges;
}

/**
 * Generates Notifications given a list of charges
 * @param {Array<Charges>} charges
 * @param {string} groupName
 * @param {string} transactionName
 */
async function generateNotifications(charges, groupName, transactionName) {
  const messages = [];
  const creditUserData = await getUser(charges[0].creditUserId);
  for (const charge of charges) {
    const debitUserData = await getUser(charge.debitUserId);
    if (debitUserData.pushToken) {
      messages.push({
        pushToken: debitUserData.pushToken,
        title: groupName,
        body: creditUserData.firstName + " " +
        creditUserData.lastName +
        ` has charged you $${charge.amount} for ${transactionName}`,
      });
    }
  }
  await sendNotifications(messages);
}

module.exports = {
  createSplit, createCashSplit,
  getSplit,
};
