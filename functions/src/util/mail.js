const nodemailer = require('nodemailer')
require("dotenv").config();

const transporter = nodemailer.createTransport({
    host: "mail.privateemail.com",
    port: 465,
    secure: true,
    auth: {
        user: "support@coswipe.net",
        pass: process.env.EMAIL_PASS,
    },
});

/**
 * Util function to send mail
 * @param {String} to 
 * @param {String} subject 
 * @param {String} text 
 * @param {String} html 
 */
async function sendMail(to, subject, text, html) {
    await transporter.sendMail({
        from: 'support@coswipe.net', 
        to, 
        subject, 
        text,
        html
    })
}
sendMail('ankilaki1020@gmail.com', "test", null, "<html><p>testing</p></html>")

module.exports = {sendMail}

