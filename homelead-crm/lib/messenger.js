// lib/messenger.js
//
// Wraps sending SMS (via Twilio) and email (via Resend).
//
// DEMO MODE: if you haven't added API keys yet, this automatically falls
// back to logging messages to the console instead of sending them for real.
// That means the whole bot works before setting up any real accounts.
// Add keys to .env and restart to start sending real messages.

require("dotenv").config();

const DEMO_MODE_SMS = !process.env.TWILIO_ACCOUNT_SID || !process.env.TWILIO_AUTH_TOKEN;
const DEMO_MODE_EMAIL = !process.env.RESEND_API_KEY;

let twilioClient = null;
if (!DEMO_MODE_SMS) {
  const twilio = require("twilio");
  twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
}

let resendClient = null;
if (!DEMO_MODE_EMAIL) {
  const { Resend } = require("resend");
  resendClient = new Resend(process.env.RESEND_API_KEY);
}

async function sendSMS(toPhone, body) {
  if (DEMO_MODE_SMS) {
    console.log(`[DEMO MODE - SMS] To: ${toPhone}\n  "${body}"`);
    return { demo: true, channel: "sms", to: toPhone, body };
  }

  const message = await twilioClient.messages.create({
    body,
    from: process.env.TWILIO_PHONE_NUMBER,
    to: toPhone,
  });
  return { demo: false, channel: "sms", sid: message.sid, to: toPhone, body };
}

async function sendEmail(toEmail, subject, body) {
  if (DEMO_MODE_EMAIL) {
    console.log(`[DEMO MODE - EMAIL] To: ${toEmail}\n  Subject: ${subject}\n  "${body}"`);
    return { demo: true, channel: "email", to: toEmail, subject, body };
  }

  const result = await resendClient.emails.send({
    from: process.env.FROM_EMAIL || "agent@example.com",
    to: toEmail,
    subject,
    text: body,
  });
  return { demo: false, channel: "email", to: toEmail, subject, body, id: result.id };
}

module.exports = {
  sendSMS,
  sendEmail,
  DEMO_MODE_SMS,
  DEMO_MODE_EMAIL,
};
