const express = require("express");
const {createSplit} = require(".");
const SplitRouter = express.Router();

SplitRouter.post("/", async (req, res) => {
  const userId = req.headers.userId;

  try {
    const groupId = req.body.groupId;
    const transactionId = req.body.transactionId;

    const splitId = await createSplit(userId, transactionId, groupId);
    res.status(201).send({splitId});
  } catch (error) {
    res.status(500).send(error.message);
  }
});

module.exports = {SplitRouter};
