const express = require("express");
const admin = require("firebase-admin");
const db = admin.firestore();
const UserRouter = express.Router();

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
