const express = require("express");
const {createUser, updateUser, getUser} = require(".");
const authenticate = require("../../util/authenticate");
const {getItem, updateItem} = require("../items");
const {PlaidClient} = require("../plaid");
const {sendMail} = require("../../util/mail");
const {generateAuthorizationConfirmationHTML} = require("../../util/legal");
const AuthRouter = express.Router();


AuthRouter.post("/signup", async (req, res) => {
  try {
    const userId = await createUser(
        req.body.firstName,
        req.body.lastName,
        req.body.email,
        req.body.phone,
        req.body.password,
        req.body.address,
    );
    res.status(201).send({userId});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

AuthRouter.post("/accept-terms", authenticate, async (req, res) => {
  const userId = req.headers.userId;

  try {
    await updateUser(userId, {
      acceptedTerms: Date.now(),
    });
    res.status(201).send("You have accepted the Terms" +
      " and Conditions for CoSwipe.");
  } catch (error) {
    res.status(500).send(error.message);
  }
});

AuthRouter.post("/authorize", authenticate, async (req, res) => {
  const userId = req.headers.userId;
  const timeLoggedIn = req.headers.timeLoggedIn;

  try {
    const userData = await getUser(userId);
    if (!userData.bank) {
      throw new Error("You must connect a bank account before authorizing.");
    }

    const itemData = await getItem(userData.bank);
    if (itemData.userId != userId) {
      res.status(401).send("User not authorized to access item");
    }

    const {data} = await PlaidClient.accountsGet({
      access_token: itemData.accessToken,
    });

    const authData = await PlaidClient.authGet({
      access_token: itemData.accessToken,
    });

    const institutionName = await PlaidClient.institutionsGetById({
      institution_id: data.item.institution_id,
      country_codes: ["US"], // Include the appropriate country codes
    }).then((response) => {
      return response.data.institution.name;
    });

    const authorization = {
      bankName: institutionName,
      bankNumber: data.accounts[0].mask,
      routingNumber: authData.data.numbers.ach[0].routing,
      name: `${userData.firstName} ${userData.lastName}`,
      address: userData.address,
      phone: userData.phone,
      timeLoggedIn,
      email: userData.email,
      ip: req.ip,
      timestamp: Date.now(),
    };

    await updateItem(userData.bank, {
      authorization,
    });

    await sendMail(
        userData.email,
        "CoSwipe Authorization Agreement",
        null,
        generateAuthorizationConfirmationHTML(authorization),
    );

    res.status(201).send("You have accepted the Authorization Agreement.");
  } catch (error) {
    res.status(400).send(error.message);
  }
});

AuthRouter.post("/set-push-token", authenticate, async (req, res) => {
  const userId = req.headers.userId;

  try {
    const token = req.body.pushToken;
    await updateUser(userId, {
      pushToken: token,
    });
    res.status(201).send("Success!");
  } catch (error) {
    res.status(500).send("Could not set Push Token for User.");
  }
});

module.exports = {AuthRouter};
