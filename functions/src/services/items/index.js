const admin = require("firebase-admin");
const {FieldValue} = require("firebase-admin/firestore");
const db = admin.firestore();

const COLLECTION_NAME = "Items";

/**
 * CREATE an Item
 * @param {UUID} itemId
 * @param {UUID} userId
 * @param {string} type
 * @param {string} accessToken
 * @param {Array<Object>} transactions
 */
async function createItem(itemId, userId, type, accessToken, transactions) {
  await db.collection(COLLECTION_NAME).doc(itemId).set({
    userId,
    type,
    accessToken,
    transactions,
  });
}

/**
 * READ and Item details
 * @param {UUID} itemId
 */
async function getItem(itemId) {
  const itemRef = db.collection(COLLECTION_NAME).doc(itemId);
  const doc = await itemRef.get();
  if (!doc.exists) {
    throw new Error("Item not found");
  } else {
    return doc.data();
  }
}

/**
 * UPDATE an Items's transactions data
 * @param {UUID} itemId
 * @param {Array} newTransactions
 */
async function updateItemTransactions(itemId, newTransactions) {
  await db.collection(COLLECTION_NAME).doc(itemId).set({
    transactions: FieldValue.arrayUnion(...newTransactions),
  }, {merge: true});
}

// DELETE: TODO

module.exports = {createItem, getItem, updateItemTransactions};
