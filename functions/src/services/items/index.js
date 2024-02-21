const admin = require("firebase-admin");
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
  await db.collection(COLLECTION_NAME).doc(itemId).get().then((ref) => {
    if (!ref.exists) {
      throw new Error("User not found");
    } else {
      return ref.data();
    }
  });
}

/**
 * UPDATE an Items's transactions data
 * @param {UUID} itemId
 * @param {Object} newTransactions
 */
async function updateItemTransactions(itemId, newTransactions) {
  const itemData = getItem(itemId);
  await db.collection(COLLECTION_NAME).doc(itemId).set({
    transactions: itemData.transactions.concat(newTransactions),
  }, {merge: true});
}

// DELETE: TODO

module.exports = {createItem, getItem, updateItemTransactions};
