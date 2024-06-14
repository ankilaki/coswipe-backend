const express = require("express");
const PlaidRouter = express.Router();
const authenticate = require("../../util/authenticate");
require("dotenv").config();
const {createItem, getItem,
  updateItemTransactions, updateItem} = require("../items");
const {updateUser} = require("../users");
const {PlaidClient} = require("./index");
const {FieldValue} = require("firebase-admin/firestore");

PlaidRouter.get("/link-token", authenticate, async (req, res) => {
  const userId = req.headers.userId;
  const type = req.query.type;

  try {
    let request = {};
    switch (type) {
      case "bank":
        request = {
          user: {
            client_user_id: userId,
          },
          client_name: "CoSwipe",
          country_codes: ["US"],
          products: ["transactions"],
          required_if_supported_products: ["auth"],
          language: "en",
          redirect_uri: "https://coswipe.net",
          webhook: process.env.API_URL + "/plaid/webhook",
          account_filters: {
            depository: {
              account_subtypes: ["checking"],
            },
          },
          transactions: {
            days_requested: 30,
          },
        };
        break;
      case "card":
        if (req.query.accessToken) {
          request = {
            user: {
              client_user_id: userId,
            },
            client_name: "CoSwipe",
            country_codes: ["US"],
            language: "en",
            redirect_uri: "https://coswipe.net",
            webhook: process.env.API_URL + "/plaid/webhook",
            account_filters: {
              credit: {
                account_subtypes: ["credit card"],
              },
              depository: {
                account_subtypes: ["checking"],
              },
            },
            transactions: {
              days_requested: 30,
            },
            update: {
              account_selection_enabled: true,
            },
            access_token: req.query.accessToken,
          };
        } else {
          request = {
            user: {
              client_user_id: userId,
            },
            client_name: "CoSwipe",
            country_codes: ["US"],
            language: "en",
            redirect_uri: "https://coswipe.net",
            webhook: process.env.API_URL + "/plaid/webhook",
            products: ["transactions"],
            account_filters: {
              credit: {
                account_subtypes: ["credit card"],
              },
              depository: {
                account_subtypes: ["checking"],
              },
            },
            transactions: {
              days_requested: 30,
            },
          };
        }

        break;
      default:
        throw new Error("Specified type not available");
    }

    const createTokenResponse = await PlaidClient.linkTokenCreate(request);
    res.send(createTokenResponse.data);
  } catch (error) {
    res.status(500).send("Error creating Link token: " + error.message);
  }
});


PlaidRouter.post("/exchange-token", authenticate, async (req, res) => {
  const userId = req.headers.userId;
  const type = req.body.type;

  try {
    if (!(type == "bank" || type == "card")) {
      throw new Error("Unsupported Type");
    }

    const response = await PlaidClient.itemPublicTokenExchange({
      public_token: req.body["publicToken"],
    });
    const accessToken = response.data.access_token;
    const itemId = response.data.item_id;

    if (type == "bank") {
      const accountsResponse = await PlaidClient.accountsGet({
        access_token: accessToken,
      });
      const processorTokenResponse = await PlaidClient.processorTokenCreate({
        access_token: accessToken,
        account_id: accountsResponse.data.accounts[0].account_id,
        processor: "achq",
      });
      const transactionsResponse = await PlaidClient.transactionsSync({
        access_token: accessToken,
      });
      const institutionResponse = await PlaidClient.institutionsGetById({
        institution_id: accountsResponse.data.item.institution_id,
        country_codes: ["US"],
      });

      await createItem(itemId, userId, type, accessToken,
          transactionsResponse.data.added.filter(
              (transaction) => transaction.amount > 0 &&
              !transaction.category.includes("Payment") &&
              !transaction.category.includes("Transfer"),
          ));
      const insData = institutionResponse.data.institution;
      await updateItem(itemId, {
        processorToken: processorTokenResponse.data.processor_token,
        accounts: accountsResponse.data.accounts,
        institution: {
          name: insData.name,
          id: insData.institution_id,
          url: insData.url ? insData.url : null,
          primaryColor: insData.primary_color ? insData.primary_color : null,
          logo: insData.logo ? insData.logo : null,
        },
      });
      await updateUser(userId, {bank: itemId});
    } else {
      const transactionsResponse = await PlaidClient.transactionsSync({
        access_token: accessToken,
      });
      await createItem(itemId, userId, type, accessToken,
          transactionsResponse.data.added.filter(
              (transaction) => transaction.amount > 0,
          ),
      );

      const accountsResponse = await PlaidClient.accountsGet({
        access_token: accessToken,
      });

      const institutionResponse = await PlaidClient.institutionsGetById({
        institution_id: accountsResponse.data.item.institution_id,
        country_codes: ["US"],
      });

      const insData = institutionResponse.data.institution;
      await updateItem(itemId, {
        accounts: accountsResponse.data.accounts,
        institution: {
          name: insData.name,
          id: insData.institution_id,
          url: insData.url ? insData.url : null,
          primaryColor: insData.primary_color ? insData.primary_color : null,
          logo: insData.logo ? insData.logo : null,
        },
      });

      await updateUser(userId, {card: FieldValue.arrayUnion(itemId)});
    }

    res.status(200).send({message: "Successfully Updated"});
  } catch (error) {
    res.status(500).send("Error exchanging token: " + error.message);
  }
});


PlaidRouter.post("/webhook", async (req, res) => {
  try {
    const type = req.body["webhook_type"];
    const code = req.body["webhook_code"];

    switch (type) {
      case "TRANSACTIONS":
        if (code == "SYNC_UPDATES_AVAILABLE") {
          const itemId = req.body["item_id"];
          const data = await getItem(itemId);
          const transactionsResponse = await PlaidClient.transactionsSync({
            access_token: data.accessToken,
          });
          await updateItemTransactions(itemId,
              transactionsResponse.data.added.filter(
                  (transaction) => transaction.amount > 0,
              ));
          res.status(200).send("Transactions updated.");
        }
        break;
      default:
        res.status(400).send(`Unexpected Webhook: ${code}`);
        break;
    }
  } catch (error) {
    res.status(500).send("Error with Webhook Event: " + error.message);
  }
});

module.exports = {PlaidRouter};
