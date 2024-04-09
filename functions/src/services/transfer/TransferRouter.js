const express = require("express");
const {createCashout} = require(".");
const TransferRouter = express.Router();

TransferRouter.post("/", async (req, res) => {
  const userId = req.headers.userId;

  try {
    await createCashout(userId);
    res.status(201).send("Your balance has been successfully cashed out.");
  } catch (error) {
    res.status(500).send(error.message);
  }
});

module.exports = {TransferRouter};
