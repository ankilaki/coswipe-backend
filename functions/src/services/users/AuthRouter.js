const express = require("express");
const {createUser} = require(".");
const AuthRouter = express.Router();


AuthRouter.post("/signup", async (req, res) => {
  try {
    const userId = await createUser(
        req.body.firstName,
        req.body.lastName,
        req.body.email,
        req.body.phone,
        req.body.password,
    );
    res.status(201).send({userId});
  } catch (error) {
    res.status(400).send(error.message);
  }
});

module.exports = {AuthRouter};
