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
 * @param {object} address
 * @return {UUID} - Id of newly created user
 */
async function createUser(firstName, lastName, email,
    phone, password, address) {
  const user = {
    firstName,
    lastName,
    email,
    phone,
    address,
    card: null,
    bank: null,
    balance: 0,
    groups: [],
    invited: [],
    transfers: [],
    acceptedTerms: false,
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

/**
 * Search for a user based on name, phone, email
 * @param {String} searchTerm
 * @return {Object} - search resutls
 */
async function searchUser(searchTerm) {
  const strSearch = searchTerm;
  const strlength = strSearch.length;
  const strFrontCode = strSearch.slice(0, strlength - 1);
  const strEndCode = strSearch.slice(strlength - 1, strSearch.length);

  const startcode = strSearch;
  const endcode = strFrontCode + String.fromCharCode(
      strEndCode.charCodeAt(0) + 1,
  );

  const searchFields = ["firstName", "lastName", "email", "phone"];
  const data = {};
  for (const field of searchFields) {
    const searchRef = await db.collection(COLLECTION_NAME)
        .where(field, ">=", startcode)
        .where(field, "<", endcode).limit(20).get();
    searchRef.forEach((snap) => {
      data[snap.id] = snap.data();
    });
  }

  return data;
}


module.exports = {createUser, getUser, updateUser, searchUser};
