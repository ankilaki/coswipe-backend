const admin = require("firebase-admin");
const db = admin.firestore();

const COLLECTION_NAME = "Users";

/**
 * CREATE a new user
 * @param {string} firstName
 * @param {string} lastName
 * @param {string} email
 * @param {string} phone
 * @param {string} password
 * @return {UUID} - Id of newly created user
 */
async function createUser(firstName, lastName, email, phone, password) {
  const user = {
    firstName,
    lastName,
    email,
    phone,
    card: null,
    bank: null,
    balance: 0,
    groups: [],
    invited: [],
    transfers: [],
  };

  const userRecord = await admin.auth().createUser({
    email: user.email,
    password,
  });

  await db.collection("Users").doc(userRecord.uid).set(user);
  return userRecord.uid;
}

/**
 * READ a user's details
 * @param {UUID} userId
 * @return {Object} User's data
 */
async function getUser(userId) {
  const userRef = db.collection(COLLECTION_NAME).doc(userId);
  const doc = await userRef.get();
  if (!doc.exists) {
    throw new Error("User not found");
  } else {
    return doc.data();
  }
}

/**
 * UPDATE a user's details
 * @param {UUID} userId
 * @param {Object} updates - contains fields with values that need to be updated
 */
async function updateUser(userId, updates) {
  await db.collection(COLLECTION_NAME).doc(userId).set(
      updates,
      {merge: true},
  );
}

// DELETE - NOT ALLOWED


module.exports = {createUser, getUser, updateUser};
