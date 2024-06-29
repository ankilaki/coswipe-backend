const {Expo} = require("expo-server-sdk");

const expo = new Expo();

/**
 * Util Function to send Push Notifications
 * @param {Array<Messages>} configMessages
 */
async function sendNotifications(configMessages) {
  const messages = [];
  for (const data of configMessages) {
    const pushToken = data.pushToken;
    // Each push token looks like ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]

    // Check that all your push tokens appear to be valid Expo push tokens
    if (!Expo.isExpoPushToken(pushToken)) {
      console.error(`Push token ${pushToken} is not a valid Expo push token`);
      continue;
    }


    // Construct a message (see https://docs.expo.io/push-notifications/sending-notifications/)
    messages.push({
      to: data.pushToken,
      sound: "default",
      body: data.body,
      title: data.title,
      data: {path: data.path},
    });
  }

  // The Expo push notification service accepts batches of notifications so
  // that you don't need to send 1000 requests to send 1000 notifications. We
  // recommend you batch your notifications to reduce the number of requests
  // and to compress them (notifications with similar content will get
  // compressed).
  const chunks = expo.chunkPushNotifications(messages);
  const tickets = [];
  (async () => {
    for (const chunk of chunks) {
      try {
        const ticketChunk = await expo.sendPushNotificationsAsync(chunk);
        console.log(ticketChunk);
        tickets.push(...ticketChunk);
        // NOTE: If a ticket contains an error code in ticket.details.error, you
        // must handle it appropriately. The error codes are listed in the Expo
        // documentation:
        // https://docs.expo.io/push-notifications/sending-notifications/#individual-errors
        // TODO
      } catch (error) {
        console.error(error);
      }
    }
  })();
}

module.exports = {sendNotifications};
