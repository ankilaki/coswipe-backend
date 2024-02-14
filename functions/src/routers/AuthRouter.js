const admin = require("firebase-admin");
const express = require("express");
const AuthRouter = express.Router();


AuthRouter.post("/signup", async (req, res) => {
  try {
    const user = {
      firstName: req.body["firstName"],
      lastName: req.body["lastName"],
      email: req.body["email"],
      phone: req.body["phone"],
      cardAccessToken: null,
      backAccessToken: null,
      balance: 0,
      friends: [],
      request: [],
      invite: [],
      group: [],
      groupRequest: [],
      splits: [],
      transfers: [],
    };

    const userRecord = await admin.auth().createUser({
      email: user.email,
      password: req.body["password"],
    });
    const db = admin.firestore();
    await db.collection("Users").doc(userRecord.uid).set(user);
    res.status(201).send({userId: userRecord.uid});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

module.exports = {AuthRouter};
