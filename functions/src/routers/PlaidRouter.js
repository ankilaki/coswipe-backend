const express = require("express");
const { Configuration, PlaidEnvironments, PlaidApi } = require("plaid");
const { API_URL } = require("../util/constants");
const PlaidRouter = express.Router();
const authenticate = require('../util/authenticate')
require("dotenv").config();

const configuration = new Configuration({
    basePath: PlaidEnvironments.development,
    baseOptions: {
        headers: {
            "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
            "PLAID-SECRET": process.env.PLAID_DEV_KEY,
        },
    },
});

const PlaidClient = new PlaidApi(configuration);

PlaidRouter.get("/link-token", authenticate, async (req, res) => {
    const userId = req.headers.uid
    const type = req.params.type
    try {

        let products = []
        switch (type) {
            case "bank":
                products = ["auth"]
                break;
            case "card": 
                products = ["transactions"] 
                break;
            default:
                throw new Error("Specified type not available") 
        }

        const request = {
            user: {
                client_user_id: userId,
            },
            client_name: "CoSwipe",
            country_codes: ["US"],
            products: products,
            language: "en",
            redirect_uri: "https://coswipe.net",
            webhook: API_URL + "/plaid/webhook"

        };

        const createTokenResponse = await PlaidClient.linkTokenCreate(request);
        res.send(createTokenResponse.data);
    } catch (error) {
        res.status(500).send("Error creating Link token: " + error.message);
    }
});

//plaid token exchange

//plaid post webhook
PlaidRouter.post("/webhook", async)



module.exports = { PlaidRouter };
