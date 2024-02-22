const admin = require("firebase-admin");
const {getUser, updateUser} = require("../users");
const {FieldValue} = require("firebase-admin/firestore");
const db = admin.firestore();

const COLLECTION_NAME = "Groups";

/**
 * CREATE a group
 * @param {String} name
 * @param {UUID} owner
 * @param {Integer} limit
 * @return {UUID} - Id for newly created group
 */
async function createGroup(name, owner, limit) {
  const group = {
    name,
    owner,
    limit: Math.min(limit, 5000),
    totalCharge: 0,
    members: [owner],
    invited: [],
    splits: [],
  };
  const groupRef = await db.collection(COLLECTION_NAME).add(group);

  await updateUser(owner, {
    groups: FieldValue.arrayUnion(groupRef.id),
  });

  return groupRef.id;
}


/**
 * READ a group's details
 * @param {UUID} groupId
 * @return {Object} - Group's data
 */
async function getGroup(groupId) {
  const grouRef = db.collection(COLLECTION_NAME).doc(groupId);
  const doc = await grouRef.get();
  if (!doc.exists) {
    throw new Error("Group not found");
  } else {
    return doc.data();
  }
}

/**
 * UPDATE a group's details
 * @param {UUID} groupId
 * @param {Object} updates
 */
async function updateGroup(groupId, updates) {
  await db.collection(COLLECTION_NAME).doc(groupId).set(
      updates,
      {merge: true},
  );
}

// DELETE - NOT ALLOWED


/**
 * Invite a user to the group
 * @param {UUID} recipientId
 * @param {UUID} userId
 * @param {UUID} groupId
 */
async function sendGroupInvite(recipientId, userId, groupId) {
  const groupData = await getGroup(groupId);
  if (!groupData.members.includes(userId)) {
    throw new Error("Requester not part of group");
  }

  await updateUser(recipientId, {
    invited: FieldValue.arrayUnion(groupId),
  });

  await updateGroup(groupId, {
    invited: FieldValue.arrayUnion(recipientId),
  });
}

/**
 * Accept an invitation to join a group
 * @param {UUID} userId
 * @param {UUID} groupId
 */
async function joinGroupInvite(userId, groupId) {
  const groupData = await getGroup(groupId);
  const userData = await getUser(userId);

  const groupIndex = userData.invited.indexOf(groupId);
  const userIndex = groupData.invited.indexOf(userId);

  if (groupIndex < 0 || userIndex < 0) {
    throw new Error("User was not invited to group");
  }

  await updateUser(userId, {
    groups: FieldValue.arrayUnion(groupId),
    invited: FieldValue.arrayRemove(groupId),
  });

  await updateGroup(groupId, {
    members: FieldValue.arrayUnion(userId),
    invited: FieldValue.arrayRemove(userId),
  });
}

module.exports = {
  createGroup, getGroup, updateGroup,
  sendGroupInvite, joinGroupInvite,
};
