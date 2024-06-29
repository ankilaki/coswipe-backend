const {createGroup, getGroup, sendGroupInvite,
  joinGroupInvite, cancelInvite, deactivateGroup, leaveGroup,
  addAdmin} = require(".");
const express = require("express");
const {getUser} = require("../users");
const {sendNotifications} = require("../../util/notifications");
const GroupRouter = express.Router();

GroupRouter.post("/", async (req, res) => {
  const userId = req.headers.userId;
  try {
    const groupId = await createGroup(req.body.name, userId, req.body.limit,
        req.body.monthly, req.body.onlyAdminCharges);
    res.status(201).send({groupId});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

GroupRouter.get("/:groupId", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    const groupData = await getGroup(groupId);

    if (groupData.members.includes(userId)) {
      res.status(200).send(groupData);
    } else if (groupData.invited.includes(userId)) {
      res.status(200).send({
        name: groupData.name,
        owner: groupData.owner,
        limit: groupData.limit,
        members: groupData.members,
      });
    } else {
      res.status(200).send({
        name: groupData.name,
      });
    }
  } catch (error) {
    res.status(500).send(error.message);
  }
});

GroupRouter.post("/:groupId/invite", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    const requesterData = await getUser(userId);
    const groupData = await getGroup(groupId);
    const messages = [];
    for (const user of req.body.invited) {
      const data = await getUser(user);
      await sendGroupInvite(user, userId, groupId);
      if (data.pushToken) {
        messages.push({
          pushToken: data.pushToken,
          title: "You've been Invited!",
          body: `${requesterData.firstName} ${requesterData.lastName} ` +
            `has invited you to join ${groupData.name}`,
          path: "/groups",
        });
      }
    }

    await sendNotifications(messages);

    res.status(201).send({status: "success"});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

GroupRouter.post("/:groupId/join", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    await joinGroupInvite(userId, groupId);
    res.status(201).send({status: "success"});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

GroupRouter.post("/:groupId/add-admin", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;
  const adminCandidateUserID = req.body.userId;

  try {
    await addAdmin(groupId, userId, adminCandidateUserID);
    res.status(201).send({status: "success"});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

GroupRouter.post("/:groupId/cancelInvite", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;
  const invited = req.body.invited;

  try {
    await cancelInvite(invited, userId, groupId);
    res.status(201).send("Invite has been cancelled.");
  } catch (error) {
    res.status(400).send(error.message);
  }
});

GroupRouter.post("/:groupId/deactivate", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    await deactivateGroup(groupId, userId);
    res.status(201).send("Group has been deactivated.");
  } catch (error) {
    res.status(401).send(error.message);
  }
});

GroupRouter.post("/:groupId/leave", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    await leaveGroup(groupId, userId);
    res.status(201).send("You have left the group.");
  } catch (error) {
    res.status(401).send(error.message);
  }
});

module.exports = {GroupRouter};
