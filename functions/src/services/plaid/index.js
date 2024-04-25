const {Configuration, PlaidEnvironments, PlaidApi} = require("plaid");
require("dotenv").config();

const configuration = new Configuration({
  basePath: process.env.ENV_NAME == "PRODUCTION" ?
    PlaidEnvironments.production :
    PlaidEnvironments.development,
  baseOptions: {
    headers: {
      "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID,
      "PLAID-SECRET": process.env.PLAID_KEY,
    },
  },
});

const PlaidClient = new PlaidApi(configuration);

module.exports = {PlaidClient};
