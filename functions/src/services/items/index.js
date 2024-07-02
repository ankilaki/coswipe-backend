const admin = require("firebase-admin");
const {FieldValue} = require("firebase-admin/firestore");
const {PlaidClient} = require("../plaid");
const {getUser} = require("../users");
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
 * Update an Item
 * @param {UUID} itemId
 * @param {Object} updates
 */
async function updateItem(itemId, updates) {
  await db.collection(COLLECTION_NAME).doc(itemId).set(
      updates,
      {merge: true},
  );
}

/**
 * UPDATE an Items's transactions data
 * @param {UUID} itemId
 * @param {Array} newTransactions
 */
async function updateItemTransactions(itemId, newTransactions) {
  const itemData = await getItem(itemId);
  const dateTimes = itemData.transactions.map(
      (transaction) => transaction.authorized_datetime,
  );
  const filteredTransactions = newTransactions.filter(
      (transaction) => {
        return !dateTimes.includes(transaction.authorized_datetime) &&
          !transaction.category.includes("Payment") &&
          !transaction.category.includes("Transfer");
      },
  );

  if (filteredTransactions.length > 0) {
    await db.collection(COLLECTION_NAME).doc(itemId).set({
      transactions: FieldValue.arrayUnion(...filteredTransactions),
    }, {merge: true});
  }
}

// DELETE: TODO

/**
 * READ transaction data from an item
 * @param {UUID} itemId
 * @param {UUID} transactionId
 * @return {Object} - transaction data
 */
async function getItemTransaction(itemId, transactionId) {
  const itemData = await getItem(itemId);
  for (const transaction of itemData.transactions) {
    if (transaction.transaction_id == transactionId) {
      return transaction;
    }
  }
  throw new Error("Transaction not in item");
}

/**
 * Indicate that transaction has already been split
 * @param {UUID} itemId
 * @param {UUID} transactionId
 * @param {UUID} splitId
 */
async function updateItemTransactionHasBeenSplitted(
    itemId, transactionId, splitId,
) {
  const itemData = await getItem(itemId);
  for (const transaction of itemData.transactions) {
    if (transaction.transaction_id == transactionId) {
      transaction.splitId = splitId;
      await db.collection(COLLECTION_NAME).doc(itemId).set({
        transactions: itemData.transactions,
      }, {merge: true});
      return;
    }
  }
  throw new Error("Transaction not in item");
}

/**
 * Remove indication that transaction has already been split
 * @param {UUID} userId
 * @param {UUID} transactionId
 * @param {UUID} splitId
 */
async function updateItemTransactionHasBeenUndone(
    userId, transactionId, splitId,
) {
  const userData = await getUser(userId);
  let testItem = userData.bank;

  while (testItem) {
    const itemData = await getItem(testItem);
    let found = false;
    for (const transaction of itemData.transactions) {
      if (transaction.transaction_id == transactionId &&
        transaction.splitId == splitId
      ) {
        transaction.splitId = null;
        await db.collection(COLLECTION_NAME).doc(testItem).set({
          transactions: itemData.transactions,
        }, {merge: true});
        found = true;
      }
    }
    if (found) {
      break;
    }
    testItem = userData.card.pop();
  }
  throw new Error("Transaction not in user's items");
}

/**
 * Manually trigger refresh of item transactions
 * @param {UUID} itemId
 */
async function refreshItem(itemId) {
  const itemData = await getItem(itemId);
  await PlaidClient.transactionsRefresh({
    access_token: itemData.accessToken,
  });
}

module.exports = {
  createItem, getItem,
  updateItemTransactions, getItemTransaction,
  updateItemTransactionHasBeenSplitted,
  updateItem, refreshItem,
  updateItemTransactionHasBeenUndone,
};
