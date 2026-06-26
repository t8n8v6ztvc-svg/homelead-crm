// lib/bot.js
//
// The bot's "brain": what to say for each trigger, and how to read a
// lead's reply and decide what it means.
//
// Intent detection uses keyword rules — fast, free, fully explainable in
// a live demo. See the upgrade note at the bottom for swapping this for
// real AI understanding via the Claude API.

function firstName(fullName) {
  if (!fullName) return "there";
  const trimmed = fullName.trim();
  const lower = trimmed.toLowerCase();
  // Group/family-style names don't have a sensible "first name."
  if (lower.startsWith("the ") || trimmed.includes("&") || lower.includes(" family")) {
    return trimmed;
  }
  return trimmed.split(" ")[0];
}

// --- Outbound message templates ---------------------------------------------

function getInquiryMessage(lead, property) {
  const name = firstName(lead.name);
  if (property) {
    return `Hi ${name}! Thanks for your interest in ${property.address} — listed at $${Number(property.price).toLocaleString()}. Would you like to schedule a showing, or do you have questions first?`;
  }
  return `Hi ${name}! Thanks for reaching out. Are you looking to buy, sell, or just have questions about a property?`;
}

function getMissedCallMessage(lead) {
  const name = firstName(lead.name);
  return `Hi! I just missed your call. I'm the AI assistant here to help — are you looking to buy, sell, or have questions about a specific property?`;
}

function getShowingReminderMessage(lead, reminder, property) {
  const name = firstName(lead.name);
  const date = new Date(reminder.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const time = new Date(reminder.date).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const address = property ? property.address : "the property";
  return `Hi ${name}! Quick reminder — your showing for ${address} is on ${date} at ${time}. Let us know if anything's changed.`;
}

// Sent right after a lead gives a date/time for a showing — confirms it
// landed on the schedule so the conversation doesn't go silent. Two
// variants depending on whether the bot was confident about the exact
// time, since it would be dishonest to confirm a time the bot only
// guessed at.
function getShowingConfirmationMessage(lead, date, property, confident) {
  const name = firstName(lead.name);
  const dateStr = date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const timeStr = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const address = property ? property.address : "the property";

  if (confident) {
    return `You're all set, ${name}! Your showing for ${address} is confirmed for ${dateStr} at ${timeStr}. See you then!`;
  }
  return `Got it, ${name}! I've put you down for ${address} on ${dateStr} around ${timeStr} — I'll confirm the exact time with you shortly.`;
}

function getFollowUpMessage(lead, followUpNumber) {
  const name = firstName(lead.name);
  const templates = [
    `Hi ${name}, just following up — still interested in moving forward? Happy to answer any questions, no pressure at all.`,
    `Hi ${name}, checking in one more time — if now's not a good time, just let me know and I'll follow up later.`,
    `Hi ${name}, this'll be my last note for now. Reply anytime if you'd like to pick this back up — happy to help whenever works for you.`,
  ];
  const idx = Math.min(followUpNumber - 1, templates.length - 1);
  return templates[idx];
}

function getCallReminderMessage(lead, reminder) {
  const name = firstName(lead.name);
  return `Hi ${name}, just a reminder we have a call scheduled. Let us know if you need to reschedule!`;
}

// --- Intent classification -------------------------------------------------

const INTENT = {
  INTERESTED: "interested",
  NOT_INTERESTED: "not_interested",
  HAS_QUESTION: "has_question",
  WANTS_CALLBACK: "wants_callback",
  WANTS_SHOWING: "wants_showing",
  UNCLEAR: "unclear",
};

function classifyReply(text) {
  const t = text.toLowerCase();

  const stopWords = ["stop", "unsubscribe", "remove me", "not interested", "no thanks", "not now"];
  if (stopWords.some((w) => t.includes(w))) {
    return INTENT.NOT_INTERESTED;
  }

  if (/\bnot\s+sure\b/.test(t)) {
    return INTENT.UNCLEAR;
  }

  const showingWords = ["showing", "schedule a tour", "see it in person", "view it", "viewing", "walk through", "open house"];
  if (showingWords.some((w) => t.includes(w))) {
    return INTENT.WANTS_SHOWING;
  }

  const callbackWords = ["call me", "give me a call", "phone call", "can you call", "talk on the phone"];
  if (callbackWords.some((w) => t.includes(w))) {
    return INTENT.WANTS_CALLBACK;
  }

  const questionMarkers = [
    "?", "how much", "what is", "what's", "whats", "how old", "how big",
    "price", "cost", "hoa", "square f", "sqft", "tax", "school", "when was",
  ];
  if (questionMarkers.some((w) => t.includes(w))) {
    return INTENT.HAS_QUESTION;
  }

  const interestedWords = ["yes", "sounds good", "interested", "sure", "let's do it", "i'm in", "im in", "definitely"];
  if (interestedWords.some((w) => t.includes(w))) {
    return INTENT.INTERESTED;
  }

  return INTENT.UNCLEAR;
}

function getAutoResponse(intent, lead) {
  const name = firstName(lead.name);
  switch (intent) {
    case INTENT.WANTS_SHOWING:
      return `Great, ${name}! What specific date and time works for you? (e.g. "Saturday at 2pm" or "June 28th at 10am") I'll get it on the schedule right away.`;
    case INTENT.INTERESTED:
      return `Awesome, ${name}! Want me to set up a showing? If so, just give me a specific date and time that works (e.g. "Saturday at 2pm") and I'll get it scheduled. Or let me know if you have questions first.`;
    case INTENT.WANTS_CALLBACK:
      return `Of course, ${name} — happy to give you a call. What's a good time today or tomorrow?`;
    case INTENT.HAS_QUESTION:
      return `Good question, ${name}! Let me get you the details — I'll follow up shortly.`;
    case INTENT.NOT_INTERESTED:
      return `No worries at all, ${name}, thanks for letting us know! Feel free to reach out anytime if that changes.`;
    case INTENT.UNCLEAR:
    default:
      return null; // unclear -> escalate to the agent, bot doesn't guess
  }
}

module.exports = {
  INTENT,
  getInquiryMessage,
  getMissedCallMessage,
  getShowingReminderMessage,
  getShowingConfirmationMessage,
  getFollowUpMessage,
  getCallReminderMessage,
  classifyReply,
  getAutoResponse,
};

// --------------------------------------------------------------------------
// UPGRADE PATH: real AI understanding instead of keyword rules
// --------------------------------------------------------------------------
// classifyReply() currently uses keyword matching for speed and predictability
// in a live demo. For production, swap the body for a Claude API call, e.g.:
//
//   const response = await fetch("https://api.anthropic.com/v1/messages", {
//     method: "POST",
//     headers: {
//       "x-api-key": process.env.ANTHROPIC_API_KEY,
//       "anthropic-version": "2023-06-01",
//       "content-type": "application/json",
//     },
//     body: JSON.stringify({
//       model: "claude-sonnet-4-6",
//       max_tokens: 50,
//       messages: [{
//         role: "user",
//         content: `Classify this real estate lead's reply into one of:
//           interested, not_interested, has_question, wants_callback,
//           wants_showing, unclear. Reply ONLY with the label.
//           Message: "${text}"`
//       }],
//     }),
//   });
//
// This understands nuance and phrasing the keyword list would miss.
