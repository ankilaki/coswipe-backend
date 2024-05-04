const express = require("express");
const {createSplit, createCashSplit} = require(".");
const SplitRouter = express.Router();

SplitRouter.post("/", async (req, res) => {
  const userId = req.headers.userId;

  try {
    const type = req.body.type;
    const groupId = req.body.groupId;
    const config = req.body.config;
    let splitId = "";
    if (type && type == "cash") {
      splitId = await createCashSplit(
          userId, groupId,
          req.body.amount, req.body.title,
          config,
      );
    } else {
      const transactionId = req.body.transactionId;
      const cardId = req.body.cardId;
      splitId = await createSplit(
          userId,
          transactionId,
          groupId,
          cardId,
          config,
      );
    }

    res.status(201).send({splitId});
  } catch (error) {
    res.status(500).send(error.message);
  }
});

module.exports = {SplitRouter};
