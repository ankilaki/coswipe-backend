const admin = require("firebase-admin");
const {
  getUser,
  checkLegallyCleared,
  updateUser,
} = require("../users");
const {getGroup, updateGroup} = require("../groups");
const {
  getItemTransaction,
  updateItemTransactionHasBeenSplitted,
  getItem,
  updateItemTransactionHasBeenUndone,
} = require("../items");
const {FieldValue} = require("firebase-admin/firestore");
const {PlaidClient} = require("../plaid");
const {createCharge, createDeduction} = require("../transfer");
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

  const totalAmountCharged = config.reduce((sum, configItem) => {
    return sum + configItem.amount;
  });

  if (totalAmountCharged > transactionData.amount) {
    throw new Error("Total amount charged across users exceeds" +
      " amount of split.");
  }

  const chargees = config.map((obj) => obj.userId);

  const charges = await verifyAndSplit(
      config,
      {userId, ...userData},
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
    splitRef.id,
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
 * UPDATE a split
 * @param {UUID} splitId
 * @param {Object} updates
 */
async function updateSplit(splitId, updates) {
  await db.collection(COLLECTION_NAME).doc(splitId).set(
      updates,
      {merge: true},
  );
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

  const totalAmountCharged = config.reduce((sum, configItem) => {
    return sum + configItem.amount;
  });

  if (totalAmountCharged > amount) {
    throw new Error("Total amount charged across users exceeds" +
      " amount of split.");
  }

  const chargees = config.map((obj) => obj.userId);

  const charges = await verifyAndSplit(
      config,
      {userId, ...userData},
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
      splitRef.id,
  );

  return splitRef.id;
}

// DELETE - NOT ALLOWED

/**
 * Used to make transactions for the split
 * @param {Array<Object>} config
 * @param {Object} creditUserData
 * @return {Array<Object>} - list of transactions that were made
 */
async function verifyAndSplit(config, creditUserData) {
  const data = [];

  const checkAndPushUserData = async (configItem) => {
    const memberId = configItem.userId;

    // Check if user is legally cleared
    await checkLegallyCleared(memberId);

    const userData = await getUser(memberId);

    if (userData.balance < configItem.amount) {
      const bankData = await getItem(userData.bank);
      const bankBalance = await PlaidClient.accountsBalanceGet({
        access_token: bankData.accessToken,
      });

      const accounts = bankBalance.data.accounts;
      const depositoryAccount = accounts.find(
          (account) => account.type === "depository",
      );

      if (!depositoryAccount) {
        throw new Error("One or more users does not" +
          " have a bank account connected.");
      }

      if ((depositoryAccount.balances.available &&
        depositoryAccount.balances.available < configItem.amount) ||
        (depositoryAccount.balances.credit &&
          depositoryAccount.balances.credit < configItem.amount)) {
        throw new Error(`${userData.firstName} ${userData.lastName}` +
          " does not have sufficient funds to cover split.");
      }
    }

    data.push({userId: memberId, ...userData, amount: configItem.amount});
  };

  await Promise.all(
      config.map((configItem) =>
        checkAndPushUserData(configItem),
      ),
  );

  const charges = await Promise.all(
      data.map(async (userData) => {
        try {
          return await createCharge(creditUserData, userData, userData.amount);
        } catch (error) {
          return error;
        }
      }),
  );

  return charges;
}

/**
 * Generates Notifications given a list of charges
 * @param {Array<Charges>} charges
 * @param {string} groupName
 * @param {string} transactionName
 * @param {UUID} splitId
 */
async function generateNotifications(
    charges, groupName,
    transactionName, splitId,
) {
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
        path: `/splits/${splitId}`,
      });
    }
  }
  await sendNotifications(messages);
}

/**
 * UNDO a give split
 * @param {UUID} userId
 * @param {UUID} splitId
 */
async function undoSplit(userId, splitId) {
  const splitData = await getSplit(splitId);
  const userData = await getUser(userId);
  const groupData = await getGroup(splitData.groupId);

  const now = new Date();
  const past48Hours = new Date(now.getTime() - (48 * 60 * 60 * 1000));
  const givenDate = new Date(splitData.timestamp);
  const within48hours = givenDate >= past48Hours && givenDate <= now;

  if (splitData.undo) {
    throw new Error("This split has already been undone.");
  }

  if (!(userId == splitData.charger ||
    (splitData.chargees.includes(userId) && within48hours) ||
    (groupData.active && groupData.owner.includes(userId))
  )) {
    throw new Error("User is not allowed to undo the provided split");
  }

  // check that charger has enough funds to undo split
  const chargerData = userId == splitData.charger ? userData :
    await getUser(splitData.charger);
  const undoAmount = splitData.charges.reduce(
      (sum, charge) => sum + charge.amount,
      0,
  );

  try {
    await checkLegallyCleared(splitData.charger);
  } catch (error) {
    throw new Error("Charger has not accepted terms, " +
      "verified their email, added a bank account, " +
      "and/or accepted the authorization agreement",
    );
  }

  if (chargerData.balance < undoAmount) {
    const bankData = await getItem(chargerData.bank);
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


    if (depositoryAccount.balances.available < undoAmount) {
      throw new Error("One or more users does not" +
        " have enough to cover split.");
    }
  }

  // deduct from charger and reimburse chargees
  // according to charges object to their balance
  const undoCharge = await createDeduction(
      {userId: splitData.charger, ...chargerData},
      undoAmount,
  );

  for (const charge of splitData.charges) {
    await updateUser(charge.debitUserId, {
      balance: FieldValue.increment(parseFloat(charge.amount.toFixed(2))),
    });
  }

  // update transactiondata if there is to remove split id
  if (splitData.type == "card") {
    await updateItemTransactionHasBeenUndone(
        chargerData,
        splitData.transactionData.transaction_id,
        splitId,
    );
  }


  // update split object to indicate that split has been undone
  await updateSplit(splitId, {
    undo: {
      userId: userId,
      timestamp: Date.now(),
      charge: undoCharge,
    },
  });

  // decrease total charge on the group
  if (!groupData.monthly || (
    givenDate.getFullYear() == now.getFullYear() &&
    givenDate.getMonth() == now.getMonth())
  ) {
    await updateGroup(splitData.groupId, {
      totalCharge: FieldValue.increment(
          parseFloat((-1 * splitData.amount).toFixed(2)),
      ),
    });
  }

  // Send Notifications
  let receivers = splitData.chargees;
  receivers.push(splitData.charger);
  receivers = receivers.filter((id) => id !== userId);
  const messages = [];
  for (const receiver of receivers) {
    const receiverData = await getUser(receiver);
    if (receiverData.pushToken) {
      messages.push({
        pushToken: receiverData.pushToken,
        title: groupData.groupName,
        body: userData.firstName + " " +
          userData.lastName +
          ` has undone a split for ${splitData.transactionData.merchant_name ?
            splitData.transactionData.merchant_name :
            splitData.transactionData.name}`,
        path: `/splits/${splitId}`,
      });
    }
  }
  await sendNotifications(messages);
}

module.exports = {
  createSplit, createCashSplit,
  getSplit, undoSplit, updateSplit,
};
