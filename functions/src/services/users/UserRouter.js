const {getUser, searchUser} = require(".");
const express = require("express");
const UserRouter = express.Router();


UserRouter.get("/", async (req, res) => {
  try {
    const term = req.query.term;
    res.status(200).send(await searchUser(term));
  } catch (error) {
    res.status(500).send(error.message);
  }
});

UserRouter.get("/:userId", async (req, res) => {
  try {
    const userId = req.params.userId;
    const requesterUserId = req.headers.userId;

    const data = await getUser(userId);

    if (userId == requesterUserId) {
      res.status(200).send({id: userId, ...data});
    } else {
      res.status(200).send({
        id: userId,
        firstName: data.firstName,
        lastName: data.lastName,
        email: data.email,
        phone: data.phone,
      });
    }
  } catch (error) {
    res.status(500).send(error);
  }
});


module.exports = {UserRouter};
