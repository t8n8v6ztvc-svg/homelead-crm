// lib/store.js
//
// Simple file-based "database" for the demo. Keeps things inspectable —
// you can open data/data.json and see exactly what the bot has done.

const fs = require("fs");
const path = require("path");

const DATA_FILE = path.join(__dirname, "..", "data", "data.json");
const SEED_FILE = path.join(__dirname, "..", "data", "seed-data.json");

function ensureDataFile() {
  if (!fs.existsSync(DATA_FILE)) {
    const seed = fs.readFileSync(SEED_FILE, "utf-8");
    fs.writeFileSync(DATA_FILE, seed);
  }
}

function readAll() {
  ensureDataFile();
  return JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
}

function writeAll(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function genId(prefix) {
  return prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

// --- Leads -----------------------------------------------------------

function getLeads() {
  return readAll().leads;
}

function getLead(id) {
  return readAll().leads.find((l) => l.id === id);
}

function createLead(fields) {
  const data = readAll();
  const newLead = {
    id: genId("lead"),
    name: fields.name,
    phone: fields.phone,
    email: fields.email || "",
    source: fields.source || "Manual entry",
    status: fields.status || "New",
    interestType: fields.interestType || "buyer",
    linkedProperties: [],
    notes: fields.notes || "",
    messages: [],
    activityLog: [
      { type: "note", text: "Lead added", timestamp: new Date().toISOString() },
    ],
    createdAt: new Date().toISOString(),
  };
  data.leads.unshift(newLead);
  writeAll(data);
  return newLead;
}

function updateLead(id, updates) {
  const data = readAll();
  const idx = data.leads.findIndex((l) => l.id === id);
  if (idx === -1) return null;
  data.leads[idx] = { ...data.leads[idx], ...updates };
  writeAll(data);
  return data.leads[idx];
}

function deleteLead(id) {
  const data = readAll();
  data.leads = data.leads.filter((l) => l.id !== id);
  // Also remove this lead from any property's linkedLeads list.
  data.properties.forEach((p) => {
    p.linkedLeads = (p.linkedLeads || []).filter((lid) => lid !== id);
  });
  writeAll(data);
  return true;
}

function appendLeadActivity(id, activity) {
  const data = readAll();
  const idx = data.leads.findIndex((l) => l.id === id);
  if (idx === -1) return null;
  data.leads[idx].activityLog.push({ ...activity, timestamp: new Date().toISOString() });
  writeAll(data);
  return data.leads[idx];
}

function appendLeadMessage(id, message) {
  const data = readAll();
  const idx = data.leads.findIndex((l) => l.id === id);
  if (idx === -1) return null;
  if (!data.leads[idx].messages) data.leads[idx].messages = [];
  data.leads[idx].messages.push({ ...message, timestamp: new Date().toISOString() });
  writeAll(data);
  return data.leads[idx];
}

// --- Properties ----------------------------------------------------------

function getProperties() {
  return readAll().properties;
}

function getProperty(id) {
  return readAll().properties.find((p) => p.id === id);
}

// Standard paperwork most real estate deals involve. Added automatically
// to every new property; agents can update each item's status and add
// one-off custom items as needed.
const DEFAULT_DOCUMENT_CHECKLIST = [
  { id: "doc_disclosure", label: "Disclosure", status: "not_started", custom: false },
  { id: "doc_inspection", label: "Inspection", status: "not_started", custom: false },
  { id: "doc_offer", label: "Offer", status: "not_started", custom: false },
  { id: "doc_appraisal", label: "Appraisal", status: "not_started", custom: false },
  { id: "doc_closing", label: "Closing docs", status: "not_started", custom: false },
];

function createProperty(fields) {
  const data = readAll();
  const newProperty = {
    id: genId("prop"),
    address: fields.address,
    price: Number(fields.price) || 0,
    status: fields.status || "For sale",
    beds: Number(fields.beds) || 0,
    baths: Number(fields.baths) || 0,
    sqft: Number(fields.sqft) || 0,
    image: fields.image || "",
    linkedLeads: [],
    notes: fields.notes || "",
    documents: DEFAULT_DOCUMENT_CHECKLIST.map((d) => ({ ...d })),
    createdAt: new Date().toISOString(),
  };
  data.properties.push(newProperty);
  writeAll(data);
  return newProperty;
}

function updateProperty(id, updates) {
  const data = readAll();
  const idx = data.properties.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  data.properties[idx] = { ...data.properties[idx], ...updates };
  writeAll(data);
  return data.properties[idx];
}

function deleteProperty(id) {
  const data = readAll();
  data.properties = data.properties.filter((p) => p.id !== id);
  data.leads.forEach((l) => {
    l.linkedProperties = (l.linkedProperties || []).filter((pid) => pid !== id);
  });
  writeAll(data);
  return true;
}

// --- Document checklist (per property) --------------------------------------

function updateDocumentStatus(propertyId, documentId, status) {
  const data = readAll();
  const property = data.properties.find((p) => p.id === propertyId);
  if (!property) return null;
  if (!property.documents) property.documents = [];
  const doc = property.documents.find((d) => d.id === documentId);
  if (!doc) return null;
  doc.status = status;
  writeAll(data);
  return property;
}

function addCustomDocument(propertyId, label) {
  const data = readAll();
  const property = data.properties.find((p) => p.id === propertyId);
  if (!property) return null;
  if (!property.documents) property.documents = [];
  const newDoc = { id: genId("doc"), label, status: "not_started", custom: true };
  property.documents.push(newDoc);
  writeAll(data);
  return property;
}

function deleteDocument(propertyId, documentId) {
  const data = readAll();
  const property = data.properties.find((p) => p.id === propertyId);
  if (!property) return null;
  property.documents = (property.documents || []).filter((d) => d.id !== documentId);
  writeAll(data);
  return property;
}

// --- Linking (bidirectional) -------------------------------------------------

function linkLeadToProperty(leadId, propertyId) {
  const data = readAll();
  const lead = data.leads.find((l) => l.id === leadId);
  const property = data.properties.find((p) => p.id === propertyId);
  if (!lead || !property) return null;

  if (!lead.linkedProperties.includes(propertyId)) lead.linkedProperties.push(propertyId);
  if (!property.linkedLeads.includes(leadId)) property.linkedLeads.push(leadId);
  writeAll(data);
  return { lead, property };
}

function unlinkLeadFromProperty(leadId, propertyId) {
  const data = readAll();
  const lead = data.leads.find((l) => l.id === leadId);
  const property = data.properties.find((p) => p.id === propertyId);
  if (!lead || !property) return null;

  lead.linkedProperties = lead.linkedProperties.filter((id) => id !== propertyId);
  property.linkedLeads = property.linkedLeads.filter((id) => id !== leadId);
  writeAll(data);
  return { lead, property };
}

// --- Reminders -------------------------------------------------------------

function getReminders() {
  return readAll().reminders;
}

function createReminder(fields) {
  const data = readAll();
  const newReminder = {
    id: genId("rem"),
    title: fields.title,
    linkedLeadId: fields.linkedLeadId || null,
    linkedPropertyId: fields.linkedPropertyId || null,
    date: fields.date,
    type: fields.type || "general",
    completed: false,
  };
  data.reminders.push(newReminder);
  writeAll(data);
  return newReminder;
}

function updateReminder(id, updates) {
  const data = readAll();
  const idx = data.reminders.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  data.reminders[idx] = { ...data.reminders[idx], ...updates };
  writeAll(data);
  return data.reminders[idx];
}

function deleteReminder(id) {
  const data = readAll();
  data.reminders = data.reminders.filter((r) => r.id !== id);
  writeAll(data);
  return true;
}

// --- Goals & dashboard aggregates --------------------------------------------

function getGoals() {
  const data = readAll();
  return data.goals || { monthlyRevenueGoal: 50000 };
}

function updateGoals(updates) {
  const data = readAll();
  data.goals = { ...(data.goals || {}), ...updates };
  writeAll(data);
  return data.goals;
}

// Real commission-based revenue stats for the Revenue page, computed from
// actual property statuses and prices — not hardcoded numbers.
function getRevenueStats() {
  const data = readAll();
  const properties = data.properties;
  const leads = data.leads;
  const commissionRate = (data.goals && data.goals.commissionRate) || 0.03; // 3% default

  const closedDeals = properties.filter((p) => p.status === "Sold");
  const underContract = properties.filter((p) => p.status === "Under contract");

  const wonDealsValue = closedDeals.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  const wonCommission = wonDealsValue * commissionRate;

  const forecastedValue = underContract.reduce((sum, p) => sum + (Number(p.price) || 0), 0);
  const forecastedCommission = forecastedValue * commissionRate + wonCommission;

  const avgCommission = closedDeals.length > 0 ? wonCommission / closedDeals.length : 0;

  // Revenue by lead source: for each closed deal, find leads linked to that
  // property and attribute the commission to their source.
  const sourceRevenue = {};
  closedDeals.forEach((property) => {
    const linkedLeads = (property.linkedLeads || []).map((id) => leads.find((l) => l.id === id)).filter(Boolean);
    const commissionPerProperty = (Number(property.price) || 0) * commissionRate;
    if (linkedLeads.length === 0) {
      sourceRevenue["Unattributed"] = (sourceRevenue["Unattributed"] || 0) + commissionPerProperty;
    } else {
      // Split evenly if multiple leads are linked to the same closed property.
      const share = commissionPerProperty / linkedLeads.length;
      linkedLeads.forEach((lead) => {
        sourceRevenue[lead.source] = (sourceRevenue[lead.source] || 0) + share;
      });
    }
  });

  return {
    forecastedCommission,
    wonCommission,
    avgCommission,
    closedDealsCount: closedDeals.length,
    underContractCount: underContract.length,
    commissionRate,
    sourceRevenue,
  };
}

// Commission earned per month, based on when properties were marked Sold.
// Since this demo doesn't track a separate "closedAt" date, we use each
// sold property's createdAt as a stand-in for when it closed.
function getMonthlyRevenueHistory(monthsBack = 8) {
  const data = readAll();
  const commissionRate = (data.goals && data.goals.commissionRate) || 0.03;
  const now = new Date();
  const months = [];

  for (let i = monthsBack - 1; i >= 0; i--) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);

    let commission = 0;
    data.properties.forEach((p) => {
      if (p.status !== "Sold") return;
      const closedAt = new Date(p.closedAt || p.createdAt);
      if (closedAt >= monthStart && closedAt < monthEnd) {
        commission += (Number(p.price) || 0) * commissionRate;
      }
    });

    months.push({
      label: monthStart.toLocaleString("default", { month: "short" }),
      commission: Math.round(commission),
    });
  }

  return months;
}



function getDashboardStats() {
  const data = readAll();
  const leads = data.leads;
  const properties = data.properties;

  const statusCounts = {
    "New inquiry": leads.filter((l) => l.status === "New" || l.status === "Info").length,
    "Showing scheduled": leads.filter((l) => l.status === "Showing").length,
    "Follow-up": leads.filter((l) => l.status === "Follow-up").length,
  };

  const sourceCounts = {};
  leads.forEach((l) => {
    sourceCounts[l.source] = (sourceCounts[l.source] || 0) + 1;
  });

  const activeListings = properties.filter((p) => p.status === "For sale").length;
  const newRequests = leads.filter((l) => {
    const created = new Date(l.createdAt);
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    return created >= dayAgo;
  }).length;

  return {
    activeListings,
    newRequests,
    totalLeads: leads.length,
    statusCounts,
    sourceCounts,
  };
}

function resetToSeed() {
  const seed = fs.readFileSync(SEED_FILE, "utf-8");
  fs.writeFileSync(DATA_FILE, seed);
}

module.exports = {
  getLeads,
  getLead,
  createLead,
  updateLead,
  deleteLead,
  appendLeadActivity,
  appendLeadMessage,
  getProperties,
  getProperty,
  createProperty,
  updateProperty,
  deleteProperty,
  updateDocumentStatus,
  addCustomDocument,
  deleteDocument,
  linkLeadToProperty,
  unlinkLeadFromProperty,
  getReminders,
  createReminder,
  updateReminder,
  deleteReminder,
  getGoals,
  updateGoals,
  getDashboardStats,
  getRevenueStats,
  getMonthlyRevenueHistory,
  resetToSeed,
};
