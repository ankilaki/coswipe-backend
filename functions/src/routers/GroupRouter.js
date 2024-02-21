const express = require("express");
const admin = require("firebase-admin");
const db = admin.firestore();
const groupRouter = express.Router();

groupRouter.post("/create", async (req, res) => {
  try {
    const group = {
      name: req.body["name"],
      owner: req.body["owner"],
      // Maximum limit of 5000/month by default
      limit: Math.min(req.body["limit"], 5000),
      totalCharge: 0,
      members: [],
      invited: req.body["invited"],
      splits: [],
    };
    const groupRef = await db.collection("Groups").add(group);
    res.status(201).send({groupId: groupRef.id});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

groupRouter.get("/:groupId", async (req, res) => {
  const groupId = req.params.groupId;
  db.collection("Groups")
      .doc(groupId)
      .get()
      .then((group) => {
        if (!group.exists) {
          throw new Error("Group not found");
        } else {
          res.status(200).json({id: group.id, data: group.data()});
        }
      })
      .catch((error) => {
        res.status(500).send(error);
      });
});

groupRouter.put("/:groupId", async (req, res) => {
  await db
      .collection("Groups")
      .doc(req.params.groupId)
      .set(req.body, {merge: true})
      .then(() => res.json({id: req.params.groupId}))
      .catch((error) => res.status(500).send(error));
});

groupRouter.post("/:groupId/invite", async (req, res) => {
  try {
    const groupId = req.params.groupId;
    const group = await db.collection("Groups").doc(groupId).get();
    if (!group.exists) {
      throw new Error("Group not found");
    }
    const invited = group.data().invited;
    invited.push(req.body["invited"]);

    await db
        .collection("Groups")
        .doc(groupId)
        .set({invited: invited}, {merge: true});
    // send an invite to the users email
    for (const email of req.body["invited"]) {
      // send invite
      db.collection("Users")
          .doc(email)
          .get()
          .then((user) => {
            if (!user.exists) {
              throw new Error("User not found");
            } else {
              const invite = user.data().invite;
              invite.push(groupId);
              db.collection("Users")
                  .doc(email)
                  .set({invite: invite}, {merge: true});
            }
          });
    }
    res.status(200).send("Invited");
  } catch (error) {
    res.status(400).send(error.message);
  }
});
