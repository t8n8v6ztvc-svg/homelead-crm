# HomeLead CRM

A real estate CRM with a working AI bot — real persistence, real intent
detection on lead replies, automatic follow-ups, and showing/call
reminders that actually fire. The visual design (sidebar, dashboard,
properties, messages, bot demo) is unchanged; everything underneath it
is now genuinely wired up instead of using placeholder/scripted data.

Runs in **demo mode** out of the box — no Twilio or Resend account
needed to try it. Bot messages are logged to your terminal instead of
sent for real until you add API keys (see "Going live" below).

---

## Run locally in VS Code

### 1. Install Node.js
Download from https://nodejs.org (LTS version)

### 2. Open project in VS Code
```
File → Open Folder → select the `homelead-crm` folder
```

### 3. Open the terminal in VS Code
```
Terminal → New Terminal  (or Ctrl + ` )
```

### 4. Install dependencies
```bash
npm install
```

### 5. Start the server
```bash
npm start
```

### 6. Open in browser
```
http://localhost:3000
```

That's it. Every time you want to run it, just open the folder in VS Code and run `npm start`.

---

## Deploy to Railway

### Option A — Deploy from GitHub (recommended)

1. Push this project to a GitHub repo:
```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/YOUR_USERNAME/homelead-crm.git
git push -u origin main
```

2. Go to https://railway.app and sign in
3. Click **New Project → Deploy from GitHub repo**
4. Select your repo
5. Railway auto-detects Node.js and runs `npm start`
6. Click the generated URL — your CRM is live 🎉

### Option B — Deploy via Railway CLI

```bash
npm install -g @railway/cli
railway login
railway init
railway up
```

---

## Project structure

```
homelead-crm/
├── server.js          ← Express server + all API routes
├── lib/
│   ├── store.js         ← JSON file "database" — leads, properties, reminders, goals
│   ├── bot.js            ← Message templates + reply intent detection
│   ├── messenger.js      ← Twilio/Resend wrapper (with demo-mode fallback)
│   └── scheduler.js       ← Follow-up nudges + reminder-triggered message firing
├── data/
│   ├── seed-data.json   ← Sample leads/properties/reminders (used on reset)
│   └── data.json        ← Live data (auto-created, resettable via /api/reset-all)
├── package.json       ← Project config & scripts
├── railway.toml       ← Railway deployment config
├── .env.example       ← Template for Twilio/Resend credentials
├── README.md
└── public/
    ├── index.html     ← Main CRM app (visual design unchanged)
    ├── css/
    │   └── style.css  ← All styles (unchanged)
    └── js/
        └── app.js     ← All frontend logic (now backed by real data)
```

---

## Features

- **Dashboard** — real metrics (active listings, new requests, lead sources) computed from actual data
- **Revenue** — real commission math (forecasted, won, average) computed from properties marked "Sold" or "Under contract," a monthly chart driven by actual closed-deal dates, and a revenue-by-lead-source breakdown showing which channels actually convert to closed deals
- **Calendar** — a real, navigable month grid (click any day to see what's scheduled, consistent regardless of your browser's timezone); a daily agenda list with back/forward arrows (and a "Today" jump button) to page through any day's reminders; reminders persist for real; showing/call reminders automatically text the linked lead an hour before the appointment (configurable), not at it
- **Properties** — real listings, add new ones, see actual linked/interested leads, each with a delete button (with confirmation) and a real paperwork checklist (disclosure, inspection, offer, appraisal, closing docs) — click any status to cycle it through Not started → Sent → Received → Signed, with a progress bar, and add your own custom one-off items per property. Each interested client also has a three-dot menu to change their status, remove them from just this property, or delete them entirely.
- **Clients** — a card-based client directory (Workspace section, between Properties and Messages) — filter by status, click a card to see/edit status, linked properties, notes, and full activity history in one place
- **Messages** — real bot inbox; click a lead, click "Send inquiry" to start a real conversation, type a reply to simulate the lead texting back and watch the bot detect intent (interested, has a question, wants a showing, wants a callback, not interested) and respond automatically. When a lead wants a showing, the bot asks for a specific date and time — a clear reply ("Saturday at 2pm," "June 28th at 10am") automatically creates a real reminder on the Calendar, linked to that lead and property, and the bot texts back a real confirmation. A vague reply ("Friday morning") still creates a reminder so nothing's lost, but the confirmation is honest about it being a placeholder ("I'll confirm the exact time shortly"), and it's flagged "Confirm time" on the Calendar for the agent to double-check.
- **Bot demo** — a scripted walkthrough of missed-call/Instagram/showing scenarios, left as a no-setup-required showcase
- **Contacts** — full contact table loaded from real data, click a row to jump to that conversation
- **Settings** — profile, bot toggles (visual only for now), and a "Demo controls" section with a real reset button that wipes everything back to the original seed data
- **Properties** — each card now has a delete button (with a confirmation prompt) — deleting a property automatically unlinks it from any clients

---

## Going live with real texts and emails

1. Create a free Twilio account at **https://www.twilio.com/try-twilio**, grab a trial number, find your Account SID and Auth Token, and verify your own phone number under Verified Caller IDs.
2. Create a free Resend account at **https://resend.com** and grab an API key.
3. Copy `.env.example` to `.env` and fill in your real values.
4. Update phone numbers in `data/seed-data.json` to your own verified number if you want to see real texts land on your phone.
5. Restart with `npm start`. Check `/api/demo-mode` or the server startup log to confirm it flipped to live.

---

## Customizing

- **Change agent name/info** → edit `public/index.html` sidebar user section
- **Add real leads** → use the "+ Add lead" button, or POST to `/api/leads` directly (e.g. from a landing page)
- **Change bot message wording** → edit the templates in `lib/bot.js`
- **Change how the bot reads replies** → edit `classifyReply()` in `lib/bot.js` — there's a comment at the bottom showing how to swap it for a real Claude API call instead of keyword matching
- **Change the commission rate** → it's stored in `data/seed-data.json` under `goals.commissionRate` (defaults to 3%) — or PATCH `/api/goals` with `{"commissionRate": 0.025}`
- **Mark a property as a closed deal** → update its status to "Sold" (via the API, or by extending the Properties page with a status dropdown) — this is what makes it count toward real revenue
- **Swap the JSON file for a real database** → replace the file read/write calls in `lib/store.js` with Postgres/MongoDB queries; the rest of the app doesn't need to change
