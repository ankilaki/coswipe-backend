const express = require("express");
const ItemRouter = express.Router();
const {PlaidClient} = require("../plaid");
const {getItem, refreshItem, updateItem} = require(".");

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

ItemRouter.post("/:itemId/update-metadata", async (req, res) => {
  try {
    const userId = req.headers.userId;
    const itemId = req.params.itemId;
    const itemData = await getItem(itemId);

    if (itemData.userId != userId) {
      res.status(401).send("User not authorized to access item");
    }

    await updateItem(itemId, {
      metadata: req.body.metadata,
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
