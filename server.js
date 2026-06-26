// server.js
//
// Run with: npm start
//
// Routes:
//   GET  /api/leads, GET /api/leads/:id, POST /api/leads, PATCH /api/leads/:id, DELETE /api/leads/:id
//   POST /api/leads/:id/contact, POST /api/leads/:id/missed-call, POST /api/leads/:id/simulate-reply
//   GET  /api/properties, GET /api/properties/:id, POST /api/properties, PATCH /api/properties/:id, DELETE /api/properties/:id
//   POST /api/link, POST /api/unlink
//   GET  /api/reminders, POST /api/reminders, PATCH /api/reminders/:id, DELETE /api/reminders/:id
//   GET  /api/dashboard-stats
//   GET  /api/goals, PATCH /api/goals
//   GET  /api/demo-mode
//   POST /webhooks/sms, POST /webhooks/missed-call
//   POST /api/reset-all

require("dotenv").config();
const express = require("express");
const path = require("path");
const store = require("./lib/store");
const bot = require("./lib/bot");
const messenger = require("./lib/messenger");
const dateParser = require("./lib/dateParser");
const scheduler = require("./lib/scheduler");

const app = express();
const PORT = process.env.PORT || 3000;

// Allows other pages (e.g. a lead-capture landing page hosted elsewhere)
// to send data to this server. Purely a server-side permission setting —
// doesn't change anything about how the dashboard looks or works.
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: false })); // Twilio webhooks send form-encoded data
app.use(express.static(path.join(__dirname, "public")));

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// --- Leads -----------------------------------------------------------

app.get("/api/leads", (req, res) => {
  res.json(store.getLeads());
});

app.get("/api/leads/:id", (req, res) => {
  const lead = store.getLead(req.params.id);
  if (!lead) return res.status(404).json({ error: "Lead not found" });
  res.json(lead);
});

app.post("/api/leads", (req, res) => {
  try {
    const { name, phone } = req.body;
    if (!name || !phone) {
      return res.status(400).json({ error: "Name and phone are required." });
    }
    const lead = store.createLead(req.body);
    res.status(201).json(lead);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create lead" });
  }
});

app.patch("/api/leads/:id", (req, res) => {
  try {
    const updated = store.updateLead(req.params.id, req.body);
    if (!updated) return res.status(404).json({ error: "Lead not found" });
    if (req.body.status) {
      store.appendLeadActivity(req.params.id, {
        type: "status_change",
        text: `Status changed to ${req.body.status}`,
      });
    }
    res.json(store.getLead(req.params.id));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update lead" });
  }
});

app.delete("/api/leads/:id", (req, res) => {
  store.deleteLead(req.params.id);
  res.json({ ok: true });
});

// --- Bot automation ----------------------------------------------------------

app.get("/api/demo-mode", (req, res) => {
  res.json({
    smsDemoMode: messenger.DEMO_MODE_SMS,
    emailDemoMode: messenger.DEMO_MODE_EMAIL,
  });
});

// Agent clicks to reach out to a new inquiry -> bot sends the first message
app.post("/api/leads/:id/contact", async (req, res) => {
  try {
    const lead = store.getLead(req.params.id);
    if (!lead) return res.status(404).json({ error: "Lead not found" });

    const propertyId = (lead.linkedProperties || [])[0];
    const property = propertyId ? store.getProperty(propertyId) : null;
    const message = bot.getInquiryMessage(lead, property);

    await messenger.sendSMS(lead.phone, message);
    if (lead.email) await messenger.sendEmail(lead.email, "Thanks for reaching out!", message);

    store.appendLeadMessage(lead.id, {
      sender: "bot", type: "inquiry", channel: lead.email ? "sms+email" : "sms", text: message,
    });
    const updated = store.updateLead(lead.id, { status: "Info" });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to contact lead" });
  }
});

// DEMO ONLY: simulate a missed call -> bot sends the auto text-back immediately
app.post("/api/leads/:id/missed-call", async (req, res) => {
  try {
    const lead = store.getLead(req.params.id);
    if (!lead) return res.status(404).json({ error: "Lead not found" });

    const message = bot.getMissedCallMessage(lead);
    await messenger.sendSMS(lead.phone, message);

    store.appendLeadMessage(lead.id, {
      sender: "bot", type: "missed_call_text_back", channel: "sms", text: message,
    });
    store.appendLeadActivity(lead.id, { type: "note", text: "Missed call — auto text-back sent" });
    const updated = store.updateLead(lead.id, { status: "New" });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send missed-call text-back" });
  }
});

// DEMO ONLY: type a reply in the dashboard instead of texting the real number
app.post("/api/leads/:id/simulate-reply", async (req, res) => {
  try {
    const { text } = req.body;
    if (!text) return res.status(400).json({ error: "Missing reply text" });
    const result = await handleIncomingReply(req.params.id, text);
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to process reply" });
  }
});

// --- Real Twilio webhooks ---------------------------------------------------

app.post("/webhooks/sms", async (req, res) => {
  try {
    const fromPhone = req.body.From;
    const text = req.body.Body;
    const leads = store.getLeads();
    const lead = leads.find((l) => l.phone === fromPhone);

    if (!lead) {
      console.log(`[WEBHOOK] Received SMS from unknown number ${fromPhone}: "${text}"`);
      return res.status(200).send("<Response></Response>");
    }

    await handleIncomingReply(lead.id, text);
    res.status(200).send("<Response></Response>");
  } catch (err) {
    console.error(err);
    res.status(500).send("<Response></Response>");
  }
});

app.post("/webhooks/missed-call", async (req, res) => {
  try {
    const fromPhone = req.body.From;
    const leads = store.getLeads();
    let lead = leads.find((l) => l.phone === fromPhone);

    if (!lead) {
      lead = store.createLead({ name: "Unknown Caller", phone: fromPhone, source: "Missed Call" });
    }

    const message = bot.getMissedCallMessage(lead);
    await messenger.sendSMS(lead.phone, message);
    store.appendLeadMessage(lead.id, {
      sender: "bot", type: "missed_call_text_back", channel: "sms", text: message,
    });

    res.status(200).send("<Response></Response>");
  } catch (err) {
    console.error(err);
    res.status(500).send("<Response></Response>");
  }
});

async function handleIncomingReply(leadId, text) {
  const lead = store.getLead(leadId);
  if (!lead) throw new Error("Lead not found");

  store.appendLeadMessage(leadId, { sender: "lead", channel: "sms", text });

  const intent = bot.classifyReply(text);
  const autoResponse = bot.getAutoResponse(intent, lead);

  let newStatus = "Follow-up";

  if (autoResponse) {
    await messenger.sendSMS(lead.phone, autoResponse);
    store.appendLeadMessage(leadId, {
      sender: "bot", type: "auto_response", channel: "sms", text: autoResponse, detectedIntent: intent,
    });

    if (intent === bot.INTENT.NOT_INTERESTED) newStatus = "Not interested";
    else if (intent === bot.INTENT.WANTS_SHOWING || intent === bot.INTENT.INTERESTED) newStatus = "Showing";
    else if (intent === bot.INTENT.WANTS_CALLBACK) newStatus = "Needs callback";
    else if (intent === bot.INTENT.HAS_QUESTION) newStatus = "Info";
  } else {
    newStatus = "Needs review";
  }

  // If this lead is already in a showing-scheduling conversation (or just
  // said they want one), check THIS message for an actual date/time. The
  // date often comes in a follow-up reply, not the message that first
  // triggered "wants a showing" — e.g. bot asks "what day works?" and the
  // lead's NEXT message is "Saturday at 2pm."
  const isSchedulingContext = intent === bot.INTENT.WANTS_SHOWING || lead.status === "Showing";
  if (isSchedulingContext) {
    await maybeCreateShowingReminder(lead, text);
  }

  const updated = store.updateLead(leadId, { status: newStatus, lastDetectedIntent: intent });
  store.appendLeadActivity(leadId, { type: "status_change", text: `Status changed to ${newStatus}` });
  return updated;
}

// Tries to extract a real date/time from the lead's message and, if
// found, creates a real reminder on the calendar automatically, then
// texts the lead back to confirm it landed — otherwise the conversation
// goes silent right after they gave a time, which looks like the bot
// dropped the request. If a date-like word is present but couldn't be
// confidently parsed, still creates a reminder (so nothing silently
// gets lost) and sends an honest "I'll confirm the exact time" message
// instead of falsely confirming a guessed time.
async function maybeCreateShowingReminder(lead, text) {
  const parsed = dateParser.parseScheduleReply(text);
  if (!parsed) return; // nothing date-like in this message at all — not every reply is scheduling

  const propertyId = (lead.linkedProperties || [])[0] || null;
  const property = propertyId ? store.getProperty(propertyId) : null;
  const propertyLabel = property ? property.address : "property";

  const reminder = store.createReminder({
    title: parsed.confident
      ? `Showing — ${propertyLabel} (${lead.name})`
      : `Showing — ${propertyLabel} (${lead.name}) — confirm exact time`,
    date: parsed.date.toISOString(),
    type: "showing",
    linkedLeadId: lead.id,
    linkedPropertyId: propertyId,
    needsTimeConfirmation: !parsed.confident,
  });

  const confirmationMessage = bot.getShowingConfirmationMessage(lead, parsed.date, property, parsed.confident);
  await messenger.sendSMS(lead.phone, confirmationMessage);
  store.appendLeadMessage(lead.id, {
    sender: "bot", type: "showing_confirmation", channel: "sms", text: confirmationMessage,
  });

  store.appendLeadActivity(lead.id, {
    type: "note",
    text: parsed.confident
      ? `Showing auto-scheduled for ${parsed.date.toLocaleString()}`
      : `Showing reminder created — exact time needs confirming`,
  });

  console.log(`[SCHEDULER] Auto-created showing reminder for ${lead.name}: ${parsed.date.toLocaleString()}${parsed.confident ? "" : " (needs time confirmation)"}`);
}

// --- Properties ----------------------------------------------------------

app.get("/api/properties", (req, res) => {
  res.json(store.getProperties());
});

app.get("/api/properties/:id", (req, res) => {
  const property = store.getProperty(req.params.id);
  if (!property) return res.status(404).json({ error: "Property not found" });
  res.json(property);
});

app.post("/api/properties", (req, res) => {
  try {
    const { address, price } = req.body;
    if (!address || !price) {
      return res.status(400).json({ error: "Address and price are required." });
    }
    const property = store.createProperty(req.body);
    res.status(201).json(property);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create property" });
  }
});

app.patch("/api/properties/:id", (req, res) => {
  const updated = store.updateProperty(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: "Property not found" });
  res.json(updated);
});

app.delete("/api/properties/:id", (req, res) => {
  store.deleteProperty(req.params.id);
  res.json({ ok: true });
});

// --- Document checklist (per property) --------------------------------------

app.patch("/api/properties/:propertyId/documents/:documentId", (req, res) => {
  try {
    const { status } = req.body;
    if (!status) return res.status(400).json({ error: "Status is required." });
    const updated = store.updateDocumentStatus(req.params.propertyId, req.params.documentId, status);
    if (!updated) return res.status(404).json({ error: "Property or document not found" });
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update document status" });
  }
});

app.post("/api/properties/:propertyId/documents", (req, res) => {
  try {
    const { label } = req.body;
    if (!label) return res.status(400).json({ error: "Label is required." });
    const updated = store.addCustomDocument(req.params.propertyId, label);
    if (!updated) return res.status(404).json({ error: "Property not found" });
    res.status(201).json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to add document" });
  }
});

app.delete("/api/properties/:propertyId/documents/:documentId", (req, res) => {
  const updated = store.deleteDocument(req.params.propertyId, req.params.documentId);
  if (!updated) return res.status(404).json({ error: "Property or document not found" });
  res.json(updated);
});

// --- Linking ---------------------------------------------------------------

app.post("/api/link", (req, res) => {
  try {
    const { leadId, propertyId } = req.body;
    if (!leadId || !propertyId) {
      return res.status(400).json({ error: "leadId and propertyId are required." });
    }
    const result = store.linkLeadToProperty(leadId, propertyId);
    if (!result) return res.status(404).json({ error: "Lead or property not found" });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to link lead and property" });
  }
});

app.post("/api/unlink", (req, res) => {
  try {
    const { leadId, propertyId } = req.body;
    const result = store.unlinkLeadFromProperty(leadId, propertyId);
    if (!result) return res.status(404).json({ error: "Lead or property not found" });
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to unlink" });
  }
});

// --- Reminders ---------------------------------------------------------------

app.get("/api/reminders", (req, res) => {
  res.json(store.getReminders());
});

app.post("/api/reminders", (req, res) => {
  try {
    const { title, date } = req.body;
    if (!title || !date) {
      return res.status(400).json({ error: "Title and date are required." });
    }
    const reminder = store.createReminder(req.body);
    res.status(201).json(reminder);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to create reminder" });
  }
});

app.patch("/api/reminders/:id", (req, res) => {
  const updated = store.updateReminder(req.params.id, req.body);
  if (!updated) return res.status(404).json({ error: "Reminder not found" });
  res.json(updated);
});

app.delete("/api/reminders/:id", (req, res) => {
  store.deleteReminder(req.params.id);
  res.json({ ok: true });
});

// --- Goals & dashboard stats -------------------------------------------------

app.get("/api/goals", (req, res) => {
  res.json(store.getGoals());
});

app.patch("/api/goals", (req, res) => {
  const updated = store.updateGoals(req.body);
  res.json(updated);
});

app.get("/api/dashboard-stats", (req, res) => {
  res.json(store.getDashboardStats());
});

app.get("/api/revenue-stats", (req, res) => {
  res.json(store.getRevenueStats());
});

app.get("/api/revenue-history", (req, res) => {
  const months = parseInt(req.query.months, 10) || 8;
  res.json(store.getMonthlyRevenueHistory(months));
});

// --- Reset ---------------------------------------------------------------

app.post("/api/reset-all", (req, res) => {
  store.resetToSeed();
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`\n🏡 HomeLead CRM running at http://localhost:${PORT}\n`);
  console.log(`SMS demo mode: ${messenger.DEMO_MODE_SMS ? "ON (no Twilio keys found, messages will be logged not sent)" : "OFF (real Twilio account connected)"}`);
  console.log(`Email demo mode: ${messenger.DEMO_MODE_EMAIL ? "ON (no Resend key found, emails will be logged not sent)" : "OFF (real Resend account connected)"}\n`);

  scheduler.start();
});
