const express = require("express");
const admin = require("firebase-admin");
const db = admin.firestore();
const UserRouter = express.Router();


UserRouter.post("", async (req, res) => {
  try {
    const user = {
      firstName: req.body["firstName"],
      lastName: req.body["lastName"],
      email: req.body["email"],

    };

    const newDoc = await db.collection("Users").add(user);
    res.status(201).send("Created a new User: " + newDoc.id);
  } catch (error) {
    res.status(400).send("Malformed User Creation");
  }
});

UserRouter.get("/:userId", async (req, res) => {
  const userId = req.params.userId;
  db.collection("Users").doc(userId).get().then((user) => {
    if (!user.exists) {
      throw new Error("User not found");
    } else {
      res.status(200).json({id: user.id, data: user.data()});
    }
  }).catch((error) => {
    res.status(500).send(error);
  });
});

UserRouter.put("/:userId", async (req, res) => {
  await db.collection("Users").doc(req.params.userId)
      .set(req.body, {merge: true})
      .then(() => res.json({id: req.params.userId}))
      .catch((error) => res.status(500).send(error));
});

module.exports = {UserRouter};
