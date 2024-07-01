const axios = require("axios").default;
const {getUser, updateUser} = require("../users");
const admin = require("firebase-admin");
const {getItem} = require("../items");
const {FieldValue} = require("firebase-admin/firestore");
require("dotenv").config();
const db = admin.firestore();
// const sdk = require("api")("@achq/v1.0#8m2n791al4j8al1f");

const COLLECTION_NAME = "Transfers";
const TRANSFER_URL = "https://www.speedchex.com/datalinks/transact.aspx";

/**
 * CREATE a transfer. Do not use Directly
 * @param {object} userData
 * @param {string} direction
 * @param {number} amount
 * @return {object} - Transfer Object
 */
async function createTransfer(userData, direction, amount) {
  if (direction !== "FromCustomer" && direction !== "ToCustomer") {
    throw new Error("Invalid Direction for transfer provided");
  }

  const bankData = await getItem(userData.bank);
  const formData = new FormData();

  const requestData = {
    "MerchantID": process.env.MERCHANT_ID,
    "Merchant_GateID": process.env.GATE_ID,
    "Merchant_GateKey": process.env.GATE_KEY,
    "Command": "ECheck.ProcessPayment",
    "CommandVersion": "2.0",
    "Amount": amount,
    "SECCode": "WEB",
    "Customer_IPAddress": bankData.authorization.ip,
    "DeliveryWindow": "FirstAvailable",
    "PaymentDirection": direction,
    "Billing_CustomerID": userData.userId,
    "Billing_CustomerName": `${userData.firstName} ${userData.lastName}`,
    "Billing_Address1": userData.address.address1,
    "Billing_Address2": userData.address.address2 ?
      userData.address.address2 : null,
    "Billing_City": userData.address.city,
    "Billing_State": userData.address.state,
    "Billing_Zip": userData.address.zip,
    "Billing_Phone": userData.phone,
    "Billing_Email": userData.email,
    "SendEmailToCustomer": "Yes",
    "TokenSource": "Plaid",
    "AccountToken": bankData.processorToken,
    "ResponseType": "JSON",
  };

  for (const [key, value] of Object.entries(requestData)) {
    formData.append(String(key), String(value));
  }

  // create ach api call

  const response = await axios.post(TRANSFER_URL, formData);

  const transfer = {
    userId: userData.userId,
    amount,
    direction,
    response: response.data,
    timestamp: Date.now(),
  };

  return transfer;
}

/**
 * Cashout a user's balance
 * @param {UUID} userId
 * @return {UUID} - Transfer Document ID
 */
async function createCashout(userId) {
  const userData = await getUser(userId);

  if (userData.balance <= 0) {
    throw new Error("User does not have funds to cash out.");
  }

  const transfer = await createTransfer(
      {...userData, userId},
      "ToCustomer",
      userData.balance,
  );
  const transferRef = await db.collection(COLLECTION_NAME).add({
    ...transfer,
    type: "cashout",
  });

  if (transfer.response.CommandStatus == "Approved") {
    await updateUser(userId, {
      balance: 0,
    });
    return transferRef.id;
  } else {
    throw new Error("Transfer was declined.");
  }
}

/**
 * ACH debit the debituserid and credit the credituserid
 * user's balance with the amount
 * @param {Object} creditUserData
 * @param {Object} debitUserData
 * @param {Number} amount
 * @return {object} - object for split details
 */
async function createCharge(creditUserData, debitUserData, amount) {
  if (debitUserData.balance >= amount) {
    await updateUser(creditUserData.userId, {
      balance: FieldValue.increment(parseFloat(amount.toFixed(2))),
    });

    await updateUser(debitUserData.userId, {
      balance: FieldValue.increment(parseFloat((-1 * amount).toFixed(2))),
    });

    return {
      debitUserId: debitUserData.userId,
      creditUserId: creditUserData.userId,
      transactionMethod: "balance",
      amount,
      timestamp: Date.now(),
    };
  } else {
    const transfer = await createTransfer(
        debitUserData,
        "FromCustomer",
        amount,
    );

    const transferRef = await db.collection(COLLECTION_NAME).add({
      debitUserId: debitUserData.userId,
      creditUserId: creditUserData.userId,
      amount,
      response: transfer.response,
      timestamp: transfer.timestamp,
      type: "charge",
    });

    if (transfer.response.CommandStatus == "Approved") {
      await updateUser(creditUserData.userId, {
        balance: FieldValue.increment(parseFloat(amount.toFixed(2))),
      });
      return {
        debitUserId: debitUserData.userId,
        creditUserId: creditUserData.userId,
        transactionMethod: "ach",
        transferId: transferRef.id,
        amount,
        timestamp: Date.now(),
      };
    } else {
      throw new Error("Transfer was declined.");
    }
  }
}

/**
 * Deducts a specific user for a given amount. Used in Undo
 * @param {Object} debitUserData
 * @param {number} amount
 * @return {Object} charge object
 */
async function createDeduction(debitUserData, amount) {
  if (debitUserData.balance >= amount) {
    await updateUser(debitUserData.userId, {
      balance: FieldValue.increment(parseFloat((-1 * amount).toFixed(2))),
    });

    return {
      debitUserId: debitUserData.userId,
      transactionMethod: "balance",
      amount,
      timestamp: Date.now(),
    };
  } else {
    const transfer = await createTransfer(
        debitUserData,
        "FromCustomer",
        amount,
    );

    const transferRef = await db.collection(COLLECTION_NAME).add({
      debitUserId: debitUserData.userId,
      amount,
      response: transfer.response,
      timestamp: transfer.timestamp,
      type: "charge",
      undo: true,
    });

    if (transfer.response.CommandStatus == "Approved") {
      return {
        debitUserId: debitUserData.userId,
        transactionMethod: "ach",
        transferId: transferRef.id,
        amount,
        timestamp: Date.now(),
      };
    } else {
      throw new Error("Transfer was declined.");
    }
  }
}

module.exports = {createCashout, createCharge, createDeduction};
