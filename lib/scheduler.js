// lib/scheduler.js
//
// The automation engine. Runs two jobs on an interval:
//
//   1. Follow-up nudges: any lead who's been messaged by the bot but
//      hasn't replied gets an automatic follow-up after a set delay.
//
//   2. Reminder-triggered messages: showing reminders and call reminders
//      that reach their due date get converted into a real message sent
//      to the linked lead.
//
// Timing is configurable via .env. Defaults are short (seconds) so you can
// watch automation happen live in a demo.

const store = require("./store");
const bot = require("./bot");
const messenger = require("./messenger");

const FOLLOWUP_INTERVAL_MS = parseInt(process.env.FOLLOWUP_INTERVAL_MS || "120000", 10);
const CHECK_INTERVAL_MS = Math.min(FOLLOWUP_INTERVAL_MS, 10000);
const MAX_FOLLOW_UPS = 2;

// How far before a showing/call the client gets reminded. Defaults to a
// real 1 hour for actual use. For demo purposes, set
// REMINDER_LEAD_TIME_MS to something small (e.g. 15000 for 15 seconds)
// in your .env so you can watch the reminder fire live.
const REMINDER_LEAD_TIME_MS = parseInt(process.env.REMINDER_LEAD_TIME_MS || String(60 * 60 * 1000), 10);

function lastBotMessageAt(lead) {
  const botMessages = (lead.messages || []).filter((m) => m.sender === "bot");
  if (botMessages.length === 0) return null;
  return new Date(botMessages[botMessages.length - 1].timestamp);
}

function leadHasReplied(lead) {
  return (lead.messages || []).some((m) => m.sender === "lead");
}

function countFollowUpsSent(lead) {
  return (lead.messages || []).filter((m) => m.sender === "bot" && m.type === "follow_up").length;
}

async function checkFollowUps() {
  const leads = store.getLeads();

  for (const lead of leads) {
    if (!lead.messages || lead.messages.length === 0) continue;
    if (leadHasReplied(lead)) continue;
    if (lead.status === "Not interested" || lead.status === "Closed") continue;

    const lastSent = lastBotMessageAt(lead);
    if (!lastSent) continue;

    const elapsed = Date.now() - lastSent.getTime();
    if (elapsed < FOLLOWUP_INTERVAL_MS) continue;

    const followUpsSent = countFollowUpsSent(lead);
    if (followUpsSent >= MAX_FOLLOW_UPS) continue;

    const nextFollowUpNumber = followUpsSent + 1;
    const message = bot.getFollowUpMessage(lead, nextFollowUpNumber);

    console.log(`[SCHEDULER] No reply from ${lead.name} in ${Math.round(elapsed / 1000)}s — sending follow-up #${nextFollowUpNumber}`);

    await messenger.sendSMS(lead.phone, message);
    store.appendLeadMessage(lead.id, {
      sender: "bot",
      type: "follow_up",
      channel: "sms",
      text: message,
    });
  }
}

async function checkReminders() {
  const reminders = store.getReminders();
  const now = new Date();

  for (const reminder of reminders) {
    if (reminder.completed) continue;
    if (reminder.reminderSent) continue;
    if (!["showing", "call"].includes(reminder.type)) continue;

    const due = new Date(reminder.date);
    const reminderFireTime = new Date(due.getTime() - REMINDER_LEAD_TIME_MS);

    // Fire once we've reached the "remind them now" window, but not
    // after the appointment itself has already passed (a reminder for
    // a showing that already happened isn't useful to send).
    if (now < reminderFireTime) continue;
    if (now > due) continue;

    const lead = reminder.linkedLeadId ? store.getLead(reminder.linkedLeadId) : null;
    if (!lead) continue;

    const property = reminder.linkedPropertyId ? store.getProperty(reminder.linkedPropertyId) : null;

    let message;
    if (reminder.type === "showing") message = bot.getShowingReminderMessage(lead, reminder, property);
    else if (reminder.type === "call") message = bot.getCallReminderMessage(lead, reminder);

    console.log(`[SCHEDULER] Reminder window reached for "${reminder.title}" — sending ${reminder.type} reminder to ${lead.name}`);

    await messenger.sendSMS(lead.phone, message);
    store.appendLeadMessage(lead.id, {
      sender: "bot",
      type: reminder.type + "_reminder",
      channel: "sms",
      text: message,
    });
    // Mark that the heads-up text was sent, but leave the reminder
    // active (not completed) — the showing/call itself hasn't happened
    // yet, so it should still show up on the calendar until the agent
    // marks it done.
    store.updateReminder(reminder.id, { reminderSent: true });
  }
}

function start() {
  console.log(`[SCHEDULER] Started. Checking every ${CHECK_INTERVAL_MS / 1000}s for follow-ups and due reminders.`);
  setInterval(() => {
    checkFollowUps();
    checkReminders();
  }, CHECK_INTERVAL_MS);
}

module.exports = { start, checkFollowUps, checkReminders };
