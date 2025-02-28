const axios = require("axios").default;
const {getUser, updateUser} = require("../users");
const admin = require("firebase-admin");
const {getItem} = require("../items");
const {FieldValue} = require("firebase-admin/firestore");
require("dotenv").config();
const db = admin.firestore();

const COLLECTION_NAME = "Transfers";
const TRANSFER_URL = "https://www.speedchex.com/datalinks/transact.aspx";

/**
 * Returns Today's date in MM-DD-YYYY format
 * @return {String}
 */
const getTodayDate = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  const year = today.getFullYear();
  return `${month}-${day}-${year}`;
};

/**
 * Returns Tomorrow's date in MM-DD-YYYY format
 * @return {String}
 */
const getTomorrowDate = () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1); // Move to next day

  const month = String(tomorrow.getMonth() + 1).padStart(2, "0");
  const day = String(tomorrow.getDate()).padStart(2, "0");
  const year = tomorrow.getFullYear();

  return `${month}-${day}-${year}`;
};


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
    const snapshot = await db.collection("ACH").orderBy("createdAt", "desc")
        .limit(1).get();
    const achDoc = snapshot.docs[0];
    const achDocData = achDoc.data();

    const chargeObj = {
      debitUserId: debitUserData.userId,
      creditUserId: creditUserData.userId,
      transactionMethod: "ach",
      amount,
      timestamp: Date.now(),
    };

    if (achDocData[debitUserData.userId]) {
      const curr = achDocData[debitUserData.userId];
      curr.charges.push(chargeObj);
      await achDoc.ref.update({
        [debitUserData.userId]: curr,
      }, {merge: true});
    } else {
      await achDoc.ref.update({
        [debitUserData.userId]: {
          charges: [chargeObj],
          ach: null,
        },

      }, {merge: true});
    }

    await updateUser(creditUserData.userId, {
      balance: FieldValue.increment(parseFloat(amount.toFixed(2))),
    });

    return chargeObj;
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

/**
 * Submits Charges for ACH Transactions
 */
async function submitCharges() {
  const todayDate = getTodayDate();
  const achDoc = db.collection("ACH").doc(todayDate);
  const achDocData = achDoc.data();

  const userIds = Object.keys(achDocData);

  for (let i = 0; i < userIds.length; i += 10) {
    const batchUserIds = userIds.slice(i, i + 10); // Process 10 keys at a time

    await Promise.all(batchUserIds.map(async (userId) => {
      const userData = {
        userId,
        ...await getUser(userId),
      };
      const config = achDocData[userId];
      const totalAmount = parseFloat(
          config.charges.reduce((sum, charge) => sum + charge.amount, 0)
              .toFixed(2),
      );

      const transfer = await createTransfer(
          userData,
          "FromCustomer",
          totalAmount,
      );

      await db.collection(COLLECTION_NAME).add({
        debitUserId: userId,
        amount: totalAmount,
        response: transfer.response,
        timestamp: transfer.timestamp,
        type: "charge",
      });

      // Update ACH Object (if needed)
    }));
  }
}

/**
 * Setup Charge Doc
 */
async function setupChargeDoc() {
  const tomorrowDate = getTomorrowDate();
  await db.collection("ACH").doc(tomorrowDate).set({});
}

module.exports = {createCashout, createCharge, createDeduction,
  submitCharges, setupChargeDoc};
