const express = require("express");
const {createSplit, createCashSplit, undoSplit, getSplit} = require(".");
const {getGroup} = require("../groups");
const SplitRouter = express.Router();

SplitRouter.post("/", async (req, res) => {
  const userId = req.headers.userId;

  try {
    const type = req.body.type;
    const groupId = req.body.groupId;
    const config = req.body.config;
    if (type && type == "cash") {
      await createCashSplit(
          userId, groupId,
          req.body.amount, req.body.title,
          config,
      );
    } else {
      const transactionId = req.body.transactionId;
      const cardId = req.body.cardId;
      await createSplit(
          userId,
          transactionId,
          groupId,
          cardId,
          config,
      );
    }

    res.status(201).send("Success");
  } catch (error) {
    res.status(500).send(error.message);
  }
});

SplitRouter.post("/:splitId/undo", async (req, res) => {
  const userId = req.headers.userId;
  const splitId = req.params.splitId;

  try {
    await undoSplit(userId, splitId);
    res.status(201).send("Success");
  } catch (error) {
    res.status(500).send(error.message);
  }
});

SplitRouter.get("/:splitId", async (req, res) => {
  const userId = req.headers.userId;
  const splitId = req.params.splitId;

  try {
    const splitData = await getSplit(splitId);
    const groupData = await getGroup(splitData.groupId);

    if (groupData.members.includes(userId)) {
      res.status(200).send(splitData);
    } else {
      res.status(401).send("User is not part of the split's group.");
    }
  } catch (error) {
    res.status(500).send(error.message);
  }
});

module.exports = {SplitRouter};
