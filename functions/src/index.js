const functions = require("firebase-functions");
const admin = require("firebase-admin");
const express = require("express");
const bodyparser = require("body-parser");
const {onRequest} = require("firebase-functions/v1/https");
const authenticate = require("./util/authenticate");

admin.initializeApp(functions.config().firebase);

const app = express();
const main = express();

const {AuthRouter} = require("./routers/AuthRouter");
app.use("/auth", AuthRouter);

const {PlaidRouter} = require("./routers/PlaidRouter");
app.use("/plaid", PlaidRouter);

const {UserRouter} = require("./routers/UserRouter");
app.use("/users", authenticate, UserRouter);

const {GroupRouter} = require("./routers/GroupRouter");
app.use("/groups", authenticate, GroupRouter);

main.use("/v1", app);
main.use(bodyparser.json());
// main.use(bodyparser.urlencoded({extended: true}))

exports.api = onRequest(main);
