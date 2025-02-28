const functions = require("firebase-functions");
const admin = require("firebase-admin");
const express = require("express");
const bodyparser = require("body-parser");
const authenticate = require("./util/authenticate");
const {logger} = require("firebase-functions");


admin.initializeApp(functions.config().firebase);
const db = admin.firestore();

const app = express();
const main = express();

const {AuthRouter} = require("./services/users/AuthRouter");
app.use("/auth", AuthRouter);

const {PlaidRouter} = require("./services/plaid/PlaidRouter");
app.use("/plaid", PlaidRouter);

const {UserRouter} = require("./services/users/UserRouter");
app.use("/users", authenticate, UserRouter);

const {GroupRouter} = require("./services/groups/GroupRouter");
app.use("/groups", authenticate, GroupRouter);

const {SplitRouter} = require("./services/splits/SplitRouter");
app.use("/splits", authenticate, SplitRouter);

const {ItemRouter} = require("./services/items/ItemRouter");
app.use("/items", authenticate, ItemRouter);

const {TransferRouter} = require("./services/transfer/TransferRouter");
app.use("/transfer", authenticate, TransferRouter);

main.use("/v1", app);
main.use(bodyparser.json());
// main.use(bodyparser.urlencoded({extended: true}))

exports.api = functions.runWith({
  vpcConnector: "coswipeconnector",
}).https.onRequest(main);

const {updateGroup} = require("./services/groups");
const {submitCharges, setupChargeDoc} = require("./services/transfer");
exports.monthlyreset = functions.pubsub.schedule("0 0 1 * *")
    .onRun(async () => {
    // get all monthly groups
      (await db.collection("Groups").where("monthly", "==", true).get())
          .forEach(async (snap) => {
            await updateGroup(snap.id, {
              totalCharge: 0,
            });
          });

      logger.log("Monthly groups were reset.");
    });

exports.dailySubmitCharges = functions.pubsub.schedule("58 23 * * *")
    .onRun(async () => {
      await submitCharges();
      logger.log("Charges were Submitted");
    });

exports.dailyCreateChargesDoc = functions.pubsub.schedule("55 23 * * *")
    .onRun(async () => {
      await setupChargeDoc();
      logger.log("Charge Doc was created");
    });
