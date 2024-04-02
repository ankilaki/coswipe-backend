/**
 * Generates HTML for Authorization confirmation
 * @param {object} authorization
 * @return {String} - HTML
 */
function generateAuthorizationConfirmationHTML(authorization) {
  const dateObject = new Date(authorization.timestamp);

  // Extracting day, month, and year components
  const day = dateObject.getDate();
  const month = dateObject.getMonth() + 1; // Month starts from 0, so adding 1
  const year = dateObject.getFullYear();

  // Adding leading zeros if necessary
  const formattedDay = String(day).padStart(2, "0");
  const formattedMonth = String(month).padStart(2, "0");

  // Returning formatted date string in MM/DD/YYYY format
  const formattedDate = `${formattedMonth}/${formattedDay}/${year}`;

  return (
    `
    <html>
        <table>
            <tr>
                <td>Agreement Date</td>
                <td>${formattedDate}</td>
            </tr>
            <tr>
                <td>Account Holder Name</td>
                <td>${authorization.name}</td>
            </tr>
            <tr>
                <td>Financial Institution</td>
                <td>${authorization.bankName}</td>
            </tr>
            <tr>
                <td>Routing Number</td>
                <td>${authorization.routingNumber}</td>
            </tr>
            <tr>
                <td>Account Number</td>
                <td>** ${authorization.bankNumber}</td>
            </tr>
        </table>
        <p/>
        <p/>
        <p>
            Thank you for signing up for direct debits from CoSwipe Inc. 
            You have authorized CoSwipe Inc to debit the bank account specified 
            above for any amount owed for charges arising from your use of 
            CoSwipe Inc’ services and/or purchase of products from CoSwipe Inc, 
            pursuant to CoSwipe Inc’ website and terms, until this 
            authorization is revoked. You may amend or cancel this 
            authorization at any time by providing notice to CoSwipe Inc with 
            30 (thirty) days notice.
        </P>
    </html>
    `);
}

module.exports = {generateAuthorizationConfirmationHTML};
