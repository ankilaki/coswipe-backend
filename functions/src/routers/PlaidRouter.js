const express = require("express");
const { Configuration, PlaidEnvironments, PlaidApi } = require("plaid");
const { API_URL } = require("../util/constants");
const PlaidRouter = express.Router();
const authenticate = require('../util/authenticate')
require("dotenv").config();
const admin = require("firebase-admin");
const db = admin.firestore();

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
    const type = req.params['type']
    try {

        let request = {}
        switch (type) {
            case "bank":
                request = {
                    user: {
                        client_user_id: userId,
                    },
                    client_name: "CoSwipe",
                    country_codes: ["US"],
                    products: ["auth", 'transfer'],
                    language: "en",
                    redirect_uri: "https://coswipe.net",
                    webhook: API_URL + "/plaid/webhook",
                    account_filters: {
                        depository: {
                            account_subtypes: ["checking"]
                        }
                    }
                }
                break;
            case "card":
                request = {
                    user: {
                        client_user_id: userId,
                    },
                    client_name: "CoSwipe",
                    country_codes: ["US"],
                    products: ["transactions"],
                    language: "en",
                    redirect_uri: "https://coswipe.net",
                    webhook: API_URL + "/plaid/webhook",
                    account_filters: {
                        depository: {
                            account_subtypes: ["checking"]
                        },
                        credit: {
                            account_subtypes: ["credit card"]
                        }, 

                    }, 
                    transactions: {
                        days_requested: 30
                    }
                }
                break;
            default:
                throw new Error("Specified type not available")
                break;
        }

        const createTokenResponse = await PlaidClient.linkTokenCreate(request);
        res.send(createTokenResponse.data);

    } catch (error) {
        res.status(500).send("Error creating Link token: " + error.message);
    }
});


PlaidRouter.post("/exchange-token", authenticate, async (req, res) => {
    const userId = req.headers.userId
    const type = req.params["type"]

    try {

        if (!(type == "bank" || type == "card")) { 
            throw new Error("Unsupported Type")
        }

        const reponse = await PlaidClient.itemPublicTokenExchange({ public_token: req.body["publicToken"] })
        const accessToken = response.data.access_token
        const itemId = response.data.item_id

        await db.collection("Items").doc(itemId).set({
            userId: userId, 
            type: type,
            accessToken: accessToken, 
            transactions: []
        });

        if (type == "bank") {
            await db.collection("Items").doc(itemId).set({
                userId: userId, 
                type: type,
                accessToken: accessToken, 
                transactions: []
            });
            await db.collection('Users').doc(userId).set({
                bank: itemId
            }, {merge: true})
        } else { 
            const transactionsResponse = await PlaidClient.transactionsSync({
                access_token: accessToken
            })
            await db.collection("Items").doc(itemId).set({
                userId: userId, 
                type: type,
                accessToken: accessToken, 
                transactions: transactionsResponse.data.added
            });
            await db.collection('Users').doc(userId).set({
                card: itemId
            }, {merge: true})

        }
    } catch (error) {
        res.status(500).send("Error exchanging token: " + error.message);
    }
})

//plaid post webhook
PlaidRouter.post("/webhook", async (req, res) => {
    try { 
        const type = req.body["webhook_type"]
        const code = req.body["webhook_code"]

        switch (type) {
            case "SYNC":
                switch (code) {
                    case "SYNC_UPDATES_AVAILABLE":
                        const itemId = req.body["item_id"]
                        const doc = db.collection('Items').doc(itemId)
                        const data = await doc.get().data()
                        const transactionsResponse = await PlaidClient.transactionsSync({
                            access_token: data.accessToken
                        })
                        const updatedTransactions = data.transactions.concat(transactionsResponse.data.added)
                        await doc.set({
                            transactions: updatedTransactions
                        }, {merge: true})
                        res.status(200).send("Transactions updated.")
                        break;
                }
                break;
            default:
                res.status(400).send(`Unexpected Webhook: ${code}`)
                break;
        } 
    } catch (error) {
        res.status(500).send("Error with Webhook Event: " + error.message);
    }

})



module.exports = { PlaidRouter };
