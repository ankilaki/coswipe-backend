const {createGroup, getGroup, sendGroupInvite, joinGroupInvite} = require(".");
const express = require("express");
const GroupRouter = express.Router();

GroupRouter.post("/", async (req, res) => {
  const userId = req.headers.userId;
  try {
    const groupId = await createGroup(req.body.name, userId, req.body.limit);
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
      res.status(401).send({error: "User not authorized to access group"});
    }
  } catch (error) {
    res.status(500).send(error.message);
  }
});

GroupRouter.post("/:groupId/invite", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    for (const user of req.body.invited) {
      await sendGroupInvite(user, userId, groupId);
    }

    res.status(201).send({status: "success"});
  } catch (error) {
    res.status(400).send(error);
  }
});

GroupRouter.post("/:groupId/join", async (req, res) => {
  const userId = req.headers.userId;
  const groupId = req.params.groupId;

  try {
    await joinGroupInvite(userId, groupId);
    res.status(201).send({status: "success"});
  } catch (error) {
    res.status(400).send(error);
  }
});

module.exports = {GroupRouter};
