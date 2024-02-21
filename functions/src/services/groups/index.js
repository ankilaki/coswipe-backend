const admin = require("firebase-admin");
const {getUser, updateUser} = require("../users");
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
    members: [],
    invited: [],
    splits: [],
  };
  const groupRef = await db.collection("Groups").add(group);
  return groupRef.id;
}


/**
 * READ a group's details
 * @param {UUID} groupId
 * @return {Object} - Group's data
 */
async function getGroup(groupId) {
  await db.collection(COLLECTION_NAME).doc(groupId).get().then((ref) => {
    if (!ref.exists) {
      throw new Error("Group not found");
    } else {
      return ref.data();
    }
  });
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
  const groupData = getGroup(groupId);
  if (!groupData.members.includes(userId)) {
    throw new Error("Reqeuster not part of group");
  }

  const recipientData = await getUser(recipientId);
  recipientData.invited.push(groupId);
  await updateUser(recipientId, {
    invited: recipientData.invited,
  });

  groupData.invited.push(recipientData);
  await updateGroup(groupId, {
    invited: groupData.invited,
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

  if ( groupIndex < 0 || userIndex < 0) {
    throw new Error("User was not invited to group");
  }

  userData.groups.push(groupId);
  userData.invited.splice(groupIndex, 1);

  updateUser(userId, {
    groups: userData.groups,
    invited: userData.invited,
  });

  groupData.members.push(userId);
  groupData.invited.splice(userIndex, 1);

  updateGroup(groupId, {
    members: groupData.members,
    invited: groupData.invited,
  });
}

module.exports = {
  createGroup, getGroup, updateGroup,
  sendGroupInvite, joinGroupInvite,
};
