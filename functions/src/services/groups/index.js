const admin = require("firebase-admin");
const {getUser, updateUser} = require("../users");
const {FieldValue} = require("firebase-admin/firestore");
const db = admin.firestore();

const COLLECTION_NAME = "Groups";

/**
 * CREATE a group
 * @param {String} name
 * @param {UUID} owner
 * @param {number} limit
 * @param {boolean} monthly
 * @param {boolean} onlyAdminCharges
 * @return {UUID} - Id for newly created group
 */
async function createGroup(name, owner, limit, monthly, onlyAdminCharges) {
  const group = {
    name,
    owner: [owner],
    active: true, // Only active groups can be charged
    onlyAdminCharges,
    limit: Math.min(limit, 5000),
    totalCharge: 0,
    monthly, // TRUE if Monthly limit, FALSE if One time Limit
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

  if (!groupData.active) {
    throw new Error("Group is not active.");
  }

  if (!groupData.owner.includes(userId)) {
    throw new Error("Only Admins can invite users.");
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

  if (!groupData.active) {
    throw new Error("Group is not active.");
  }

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

/**
 * Cancel an invite to join a group
 * @param {UUID} recieverId
 * @param {UUID} requesterId
 * @param {UUID} groupId
 */
async function cancelInvite(recieverId, requesterId, groupId) {
  const groupData = await getGroup(groupId);

  if (!groupData.owner.includes(requesterId) && recieverId != requesterId) {
    throw new Error("Only Admins can cancel an invitation.");
  }

  if (!groupData.invited.includes(recieverId)) {
    throw new Error("User was not invited to the group.");
  }

  // remove receivedId from invited in group doc and user doc for receiver Id
  await updateUser(recieverId, {
    invited: FieldValue.arrayRemove(groupId),
  });

  await updateGroup(groupId, {
    invited: FieldValue.arrayRemove(recieverId),
  });
}

/**
 * Deactivate a group
 * @param {UUID} groupId
 * @param {UUID} requesterId
 */
async function deactivateGroup(groupId, requesterId) {
  const groupData = await getGroup(groupId);
  if (!groupData.owner.includes(requesterId)) {
    throw new Error("Only Admins can deactivate a group");
  }

  await updateGroup(groupId, {
    active: false,
  });
}

/**
 * Leave a group
 * @param {UUID} groupId
 * @param {UUID} requesterId
 */
async function leaveGroup(groupId, requesterId) {
  const groupData = await getGroup(groupId);
  if (!groupData.members.includes(requesterId)) {
    throw new Error("User is not in the group");
  }

  if (groupData.owner.includes(requesterId) && groupData.owner.length == 1) {
    throw new Error("Sole Admin cannot leave the group");
  }

  if (groupData.owner.includes(requesterId)) {
    await updateGroup(groupId, {
      members: FieldValue.arrayRemove(requesterId),
      owner: FieldValue.arrayRemove(requesterId)
    });
  } else {
    await updateGroup(groupId, {
      members: FieldValue.arrayRemove(requesterId),
    });
  }
  
}

/**
 * Add an admin to the group
 * @param {UUID} groupId
 * @param {UUID} requesterId
 * @param {UUID} userId
 */
async function addAdmin(groupId, requesterId, userId) {
  const groupData = await getGroup(groupId);

  if (!groupData.owner.includes(requesterId)) {
    throw new Error("Only Admins can promote others to admin");
  }

  if (!groupData.members.includes(userId)) {
    throw new Error("User is not a member of the group.");
  }

  await updateGroup(groupId, {
    owner: FieldValue.arrayUnion(userId),
  });
}

module.exports = {
  createGroup, getGroup, updateGroup,
  sendGroupInvite, joinGroupInvite, cancelInvite,
  deactivateGroup, leaveGroup, addAdmin,
};
