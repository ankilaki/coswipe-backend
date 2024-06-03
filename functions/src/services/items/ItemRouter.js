const express = require("express");
const ItemRouter = express.Router();
const {PlaidClient} = require("../plaid");
const {getItem, refreshItem, updateItem, updateItemTransactions} = require(".");

ItemRouter.get("/:itemId", async (req, res) => {
  try {
    const userId = req.headers.userId;
    const itemId = req.params.itemId;
    const itemData = await getItem(itemId);

    if (itemData.userId != userId) {
      res.status(401).send("User not authorized to access item");
    }

    const response = await PlaidClient.accountsGet({
      access_token: itemData.accessToken,
    });

    res.status(200).send({
      ...itemData,
      mask: response.data.accounts[0].mask,
      name: response.data.accounts[0].name,
      officialName: response.data.accounts[0].official_name,
      subtype: response.data.accounts[0].subtype,
      type: response.data.accounts[0].type,
    });
  } catch (error) {
    res.status(500).send(error.message);
  }
});

ItemRouter.post("/:itemId/initialize-card", async (req, res) => {
  try {
    const userId = req.headers.userId;
    const itemId = req.params.itemId;
    const itemData = await getItem(itemId);

    if (itemData.userId != userId) {
      res.status(401).send("User not authorized to access item");
    }

    const transactionsResponse = await PlaidClient.transactionsSync({
      access_token: itemData.accessToken,
    });
    const accountsResponse = await PlaidClient.accountsGet({
      access_token: itemData.accessToken,
    });
    await updateItemTransactions(itemId,
        transactionsResponse.data.added.filter(
            (transaction) => transaction.amount > 0,
        ));

    await updateItem(itemId, {
      accounts: accountsResponse.data.accounts,
    });
    res.status(201).send("Success");
  } catch (error) {
    res.status(500).send(error.message);
  }
});

ItemRouter.post("/:itemId/refresh", async (req, res) => {
  try {
    const itemId = req.params.itemId;
    await refreshItem(itemId);
    res.status(201).send("Refresh request sent.");
  } catch (error) {
    res.status(500).send(error.message);
  }
});


module.exports = {ItemRouter};
