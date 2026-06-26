// lib/dateParser.js
//
// Extracts a real date/time from a lead's reply, for the narrow set of
// phrasings people actually use when confirming a showing time. This is
// intentionally NOT a full natural-language date parser — it's built to
// be reliable on common cases and honest about failing on ambiguous
// ones, rather than guessing wrong in a live demo.
//
// Handles:
//   - Explicit dates: "6/28", "6/28/2026", "June 28", "June 28th"
//   - Relative days: "tomorrow", "today"
//   - Day names, optionally "next": "Saturday", "next Friday"
//   - Times: "2pm", "2:30pm", "10am", "at 2", "morning", "afternoon", "evening"
//
// Returns { date: Date, confident: boolean } or null if nothing
// resembling a date was found at all.

const DAY_NAMES = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTH_NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const TIME_OF_DAY_DEFAULTS = { morning: 10, afternoon: 14, evening: 18 };

function findTime(text) {
  // Explicit time like "2pm", "2:30pm", "at 10am"
  const explicit = text.match(/\b(\d{1,2})(:(\d{2}))?\s?(am|pm)\b/i);
  if (explicit) {
    let hour = parseInt(explicit[1], 10);
    const minute = explicit[3] ? parseInt(explicit[3], 10) : 0;
    const isPM = explicit[4].toLowerCase() === "pm";
    if (isPM && hour < 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
    return { hour, minute, confident: true };
  }

  // General time-of-day words
  for (const [word, hour] of Object.entries(TIME_OF_DAY_DEFAULTS)) {
    if (text.includes(word)) {
      return { hour, minute: 0, confident: false }; // a reasonable guess, not a stated time
    }
  }

  return null;
}

function findDate(text, now) {
  const t = text.toLowerCase();

  if (/\btoday\b/.test(t)) {
    return { date: new Date(now), confident: true };
  }
  if (/\btomorrow\b/.test(t)) {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    return { date: d, confident: true };
  }

  // Explicit numeric date: 6/28 or 6/28/2026
  const numeric = t.match(/\b(\d{1,2})\/(\d{1,2})(\/(\d{2,4}))?\b/);
  if (numeric) {
    const month = parseInt(numeric[1], 10) - 1;
    const day = parseInt(numeric[2], 10);
    const year = numeric[4] ? (numeric[4].length === 2 ? 2000 + parseInt(numeric[4], 10) : parseInt(numeric[4], 10)) : now.getFullYear();
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return { date: d, confident: true };
  }

  // "June 28" or "June 28th"
  for (let i = 0; i < MONTH_NAMES.length; i++) {
    const monthMatch = t.match(new RegExp(`\\b${MONTH_NAMES[i]}\\s+(\\d{1,2})(st|nd|rd|th)?\\b`));
    if (monthMatch) {
      const day = parseInt(monthMatch[1], 10);
      const d = new Date(now.getFullYear(), i, day);
      if (!isNaN(d.getTime())) return { date: d, confident: true };
    }
  }

  // Day name, e.g. "Saturday" or "next Friday"
  for (let i = 0; i < DAY_NAMES.length; i++) {
    if (t.includes(DAY_NAMES[i])) {
      const isNextWeek = /\bnext\s+\w*$/.test(t.split(DAY_NAMES[i])[0]) || t.includes(`next ${DAY_NAMES[i]}`);
      const d = new Date(now);
      const currentDay = d.getDay();
      let daysAhead = (i - currentDay + 7) % 7;
      if (daysAhead === 0) daysAhead = 7; // "Saturday" said on a Saturday means next Saturday, not today
      if (isNextWeek) daysAhead += 7;
      d.setDate(d.getDate() + daysAhead);
      return { date: d, confident: true };
    }
  }

  return null;
}

// Main entry point. `now` is injectable for testing; defaults to the
// real current time.
function parseScheduleReply(text, now = new Date()) {
  const dateResult = findDate(text, now);
  const timeResult = findTime(text);

  if (!dateResult && !timeResult) {
    return null; // nothing date-like in this message at all
  }

  const finalDate = dateResult ? new Date(dateResult.date) : new Date(now);
  if (timeResult) {
    finalDate.setHours(timeResult.hour, timeResult.minute, 0, 0);
  } else {
    finalDate.setHours(10, 0, 0, 0); // default to a reasonable mid-morning slot
  }

  // Since the bot explicitly asks for a specific date AND time, only
  // treat this as fully confident when both were actually stated and
  // the time was explicit (e.g. "2pm"), not a vague time-of-day guess
  // or a missing time silently defaulted to 10am.
  const confident = !!dateResult && dateResult.confident && !!timeResult && timeResult.confident;

  return { date: finalDate, confident };
}

module.exports = { parseScheduleReply };
