const admin = require("firebase-admin");
const {getUser, updateUser} = require("../users");
const {getGroup, updateGroup} = require("../groups");
const {
  getItemTransaction,
  updateItemTransactionHasBeenSplitted,
} = require("../items");
const {FieldValue} = require("firebase-admin/firestore");
const db = admin.firestore();

const COLLECTION_NAME = "Splits";

/**
 * CREATE a split
 * @param {UUID} userId
 * @param {UUID} transactionId
 * @param {UUID} groupId
 * @return {UUID} - created split Id
 */
async function createSplit(userId, transactionId, groupId) {
  const userData = await getUser(userId);
  const groupData = await getGroup(groupId);

  if (!groupData.active) {
    throw new Error("Group is not active.");
  }

  if (!groupData.members.includes(userId)) {
    throw new Error("User not a member of the group.");
  }

  if (groupData.onlyAdminCharges && userId != groupData.owner) {
    throw new Error("Only Admins can charge this group.");
  }

  if (groupData.members.length < 2) {
    throw new Error("At least 2 members must be a part" +
    " of the group to split transactions.");
  }

  const transactionData = await getItemTransaction(
      userData.card,
      transactionId,
  );

  if (transactionData.splitId) {
    throw new Error("Transaction has already been split.");
  }

  if (transactionData.amount + groupData.totalCharge > groupData.limit) {
    throw new Error("Transaction cannot be split because it" +
            " exceeds monthly limit set for group.");
  }

  // check if transaction has already been splitted

  const splitAmount = parseFloat((
    transactionData.amount / groupData.members.length
  ).toFixed(2));
  groupData.members.splice(
      groupData.members.indexOf(userId),
      1,
  );
  const charges = await verifyAndSplit(
      groupData.members,
      {userId, ...userData},
      splitAmount,
  );

  // create split object
  const split = {
    charger: userId,
    amount: transactionData.amount,
    groupId,
    chargees: groupData.members,
    charges,
    transactionData,
    timestamp: Date.now(),
  };

  const splitRef = await db.collection(COLLECTION_NAME).add(split);

  await updateGroup(groupId, {
    splits: FieldValue.arrayUnion(splitRef.id),
    totalCharge: groupData.totalCharge + transactionData.amount,
  });

  await updateItemTransactionHasBeenSplitted(
      userData.card,
      transactionId,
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
  // get all the user data
  const data = [];
  for (const memberId of members) {
    const userData = await getUser(memberId);
    if (userData.balance < amount) {
      throw new Error("One or more users does not have enough to cover split.");
    }
    data.push({userId: memberId, ...userData});
  }

  const charges = [];
  for (const userData of data) {
    charges.push(await createCharge(userData, creditUserData, amount));
  }

  return charges;
}

/**
 * CREATE a charge between two users
 * @param {Object} debitUserData
 * @param {Object} creditUserData
 * @param {Float} amount
 * @return {Object} - charge object
 */
async function createCharge(debitUserData, creditUserData, amount) {
  // deduct from balance
  await updateUser(debitUserData.userId, {
    balance: debitUserData.balance - amount,
  });

  await updateUser(creditUserData.userId, {
    balance: creditUserData.balance + amount,
  });

  return {
    debitUserId: debitUserData.userId,
    creditUserId: creditUserData.userId,
    transactionMethod: "balance",
    amount,
    timestamp: Date.now(),
  };
}

module.exports = {createSplit, getSplit};
