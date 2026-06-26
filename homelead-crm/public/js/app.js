// app.js — HomeLead CRM
// Same visual design and function names as before. Underneath, every
// page now loads real data from the server and the bot is genuinely
// wired up (real intent detection, real follow-ups, real persistence).

let leads = [];
let properties = [];
let reminders = [];
let goals = {};
let dashboardStats = {};

let activeConvLeadId = null;
let activePlatformFilter = 'all';

// ===================== NAVIGATION =====================

function nav(name, el) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nb').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  el.classList.add('active');
  const titles = {
    dashboard: 'Dashboard', revenue: 'Revenue', calendar: 'Calendar',
    properties: 'Properties', clients: 'Clients', messages: 'Messages', botdemo: 'Bot demo — live',
    contacts: 'Contacts', settings: 'Settings'
  };
  document.getElementById('pg-title').textContent = titles[name] || name;

  if (name === 'dashboard') loadDashboard();
  if (name === 'revenue') setTimeout(initRevChart, 80);
  if (name === 'calendar') loadCalendar();
  if (name === 'properties') loadProperties();
  if (name === 'clients') loadClients();
  if (name === 'messages') loadMessagesList();
  if (name === 'contacts') loadContacts();
  if (name === 'botdemo') loadScenario('missed-call', document.querySelector('.scenario-btn'));
}

// ===================== TOAST =====================

function toast(msg) {
  const t = document.getElementById('toast');
  t.querySelector('span').textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3000);
}

// ===================== HELPERS =====================

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str || '';
  return div.innerHTML;
}

function initials(name) {
  if (!name) return '?';
  return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}

function formatMoney(n) {
  if (n === undefined || n === null) return '$0';
  return '$' + Number(n).toLocaleString();
}

const AVATAR_COLORS = [
  { bg: '#eff6ff', cl: '#1d4ed8' },
  { bg: '#f0fdf4', cl: '#15803d' },
  { bg: '#fffbeb', cl: '#b45309' },
  { bg: '#fef2f2', cl: '#b91c1c' },
  { bg: '#f5f3ff', cl: '#6d28d9' },
];
function avatarColorFor(id) {
  // Deterministic color based on id so the same lead always gets the same color.
  let hash = 0;
  for (let i = 0; i < (id || '').length; i++) hash = (hash + id.charCodeAt(i)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[hash];
}

const SOURCE_TAG_CLASS = { Facebook: 'tag-blue', Instagram: 'tag-purple', TikTok: 'tag-slate', 'Missed Call': 'tag-red', 'Manual entry': 'tag-slate', Referral: 'tag-green', Website: 'tag-blue' };
const STATUS_TAG_CLASS = {
  Showing: 'tag-blue', Info: 'tag-slate', 'Follow-up': 'tag-amber', New: 'tag-green',
  'Not interested': 'tag-slate', 'Needs callback': 'tag-amber', 'Needs review': 'tag-red', Closed: 'tag-green',
};

function timeAgo(iso) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return mins + 'm';
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + 'h';
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  return days + 'd';
}

// ===================== DATA LOADING =====================

async function loadAllData() {
  const [l, p, r, g] = await Promise.all([
    fetch('/api/leads').then(x => x.json()),
    fetch('/api/properties').then(x => x.json()),
    fetch('/api/reminders').then(x => x.json()),
    fetch('/api/goals').then(x => x.json()),
  ]);
  leads = l; properties = p; reminders = r; goals = g;
}

// ===================== DASHBOARD =====================

async function loadDashboard() {
  await loadAllData();
  const stats = await fetch('/api/dashboard-stats').then(x => x.json());
  dashboardStats = stats;

  // Metric cards
  const activeListingsEl = document.querySelector('#page-dashboard .metric-val');
  if (activeListingsEl) {
    const metricVals = document.querySelectorAll('#page-dashboard .metric-val');
    if (metricVals[0]) metricVals[0].textContent = stats.activeListings;
    if (metricVals[1]) metricVals[1].textContent = stats.newRequests;
  }

  // Recent requests list
  const recentList = document.getElementById('recent-leads');
  if (recentList) {
    const recent = leads.slice(0, 5);
    recentList.innerHTML = recent.map(l => {
      const color = avatarColorFor(l.id);
      const linkedProp = (l.linkedProperties || [])[0] ? properties.find(p => p.id === l.linkedProperties[0]) : null;
      return `
        <div class="lead-row" style="cursor:pointer;" onclick="nav('messages', document.querySelector('[onclick*=messages]')); setTimeout(()=>openMessagesThread('${l.id}'), 50);">
          <div class="av" style="background:${color.bg};color:${color.cl};">${initials(l.name)}</div>
          <div class="lead-info"><div class="lead-name">${escapeHtml(l.name)}</div><div class="lead-sub">${escapeHtml(linkedProp ? linkedProp.address : l.source)}</div></div>
          <span class="tag ${STATUS_TAG_CLASS[l.status] || 'tag-slate'}">${escapeHtml(l.status)}</span>
        </div>`;
    }).join('') || '<div style="color:#94a3b8;font-size:12.5px;padding:12px 0;">No leads yet.</div>';
  }

  // Lead sources breakdown (reuses the existing pipe-row markup pattern)
  const sourceRows = document.querySelectorAll('#page-dashboard .card-title');
  // Find the "Lead sources" section and rebuild its pipe-rows based on real counts.
  const total = leads.length || 1;
  const sourceContainer = Array.from(document.querySelectorAll('#page-dashboard .card-title'))
    .find(el => el.textContent.trim() === 'Lead sources');
  if (sourceContainer) {
    const sourceColors = { Instagram: '#e1306c', Facebook: '#1877f2', TikTok: '#010101', 'Missed Call': '#94a3b8', 'Manual entry': '#64748b', Referral: '#059669', Website: '#2563eb' };
    let html = '';
    Object.entries(dashboardStats.sourceCounts || {}).forEach(([source, count]) => {
      const pct = Math.round((count / total) * 100);
      html += `<div class="pipe-row"><div class="pipe-lbl">${escapeHtml(source)}</div><div class="pipe-bg"><div class="pipe-fill" style="width:${pct}%;background:${sourceColors[source] || '#64748b'};"></div></div><div class="pipe-ct" style="width:32px;">${pct}%</div></div>`;
    });
    // Replace everything after the "Lead sources" title up to the end of its card.
    let sibling = sourceContainer.nextElementSibling;
    while (sibling) {
      const next = sibling.nextElementSibling;
      sibling.remove();
      sibling = next;
    }
    sourceContainer.insertAdjacentHTML('afterend', html);
  }
}

// ===================== ADD PROPERTY MODAL =====================

function openPropertyModal() {
  document.getElementById('add-property-modal').classList.add('open');
}
function closePropertyModal() {
  document.getElementById('add-property-modal').classList.remove('open');
}

async function submitProperty() {
  const address = document.getElementById('prop-address').value.trim();
  const price = document.getElementById('prop-price').value;
  const status = document.getElementById('prop-status').value;
  const beds = document.getElementById('prop-beds').value;
  const baths = document.getElementById('prop-baths').value;
  const sqft = document.getElementById('prop-sqft').value;
  const image = document.getElementById('prop-image').value.trim();

  if (!address || !price) return toast('Address and price are required');

  const res = await fetch('/api/properties', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ address, price: Number(price), status, beds: Number(beds) || 0, baths: Number(baths) || 0, sqft: Number(sqft) || 0, image })
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    return toast(data.error || 'Failed to add property');
  }
  closePropertyModal();
  toast('Property added');
  ['prop-address', 'prop-price', 'prop-beds', 'prop-baths', 'prop-sqft', 'prop-image'].forEach(id => document.getElementById(id).value = '');
  await loadProperties();
}

async function confirmDeleteProperty(propertyId, address) {
  const sure = confirm(`Delete "${address}"? Any clients linked to it will be unlinked. This can't be undone.`);
  if (!sure) return;

  await fetch(`/api/properties/${propertyId}`, { method: 'DELETE' });
  toast('Property deleted');
  await loadProperties();
}

// ===================== CLIENT ROW MENU (on Properties cards) =====================
// The three-dot menu next to each interested client lets the agent
// change that client's status or remove/delete them right from the
// property card, without having to jump to the Clients page.

function toggleClientRowMenu(menuId) {
  const isOpen = document.getElementById(menuId)?.classList.contains('open');
  document.querySelectorAll('.client-row-dropdown.open').forEach(el => el.classList.remove('open'));
  if (!isOpen) document.getElementById(menuId)?.classList.add('open');
}

// Close any open client-row dropdown when clicking anywhere else on the page.
document.addEventListener('click', (e) => {
  if (!e.target.closest('.client-row-dropdown') && !e.target.closest('.client-row-menu-btn')) {
    document.querySelectorAll('.client-row-dropdown.open').forEach(el => el.classList.remove('open'));
  }
});

async function updateClientStatusFromProperty(leadId, status, menuId) {
  document.getElementById(menuId)?.classList.remove('open');
  await fetch(`/api/leads/${leadId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  toast('Status updated');
  await loadProperties();
}

async function removeClientFromProperty(leadId, propertyId, menuId) {
  document.getElementById(menuId)?.classList.remove('open');
  const sure = confirm("Remove this client from this property? They'll stay in your Clients list, just no longer linked to this listing.");
  if (!sure) return;

  await fetch('/api/unlink', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ leadId, propertyId }),
  });
  toast('Removed from property');
  await loadProperties();
}

async function confirmDeleteClient(leadId, name, menuId) {
  document.getElementById(menuId)?.classList.remove('open');
  const sure = confirm(`Delete ${name} entirely? This removes them from Clients, Contacts, and every property they're linked to. This can't be undone.`);
  if (!sure) return;

  await fetch(`/api/leads/${leadId}`, { method: 'DELETE' });
  toast('Client deleted');
  await loadProperties();
}

// ===================== ADD LEAD MODAL =====================

function openModal() {
  document.getElementById('add-lead-modal').classList.add('open');
}
function closeModal() {
  document.getElementById('add-lead-modal').classList.remove('open');
}

async function submitLead() {
  const name = document.getElementById('lead-name').value.trim();
  const phone = document.getElementById('lead-phone').value.trim();
  const email = document.getElementById('lead-email').value.trim();
  const sourceEl = document.getElementById('lead-source');
  const source = sourceEl ? sourceEl.value : 'Manual entry';
  if (!name || !phone) return toast('Name and phone are required');

  const res = await fetch('/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, phone, email, source, status: 'New' })
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    return toast(data.error || 'Failed to add lead');
  }
  const lead = await res.json();
  closeModal();
  toast('Lead added — bot will follow up');
  document.getElementById('lead-name').value = '';
  document.getElementById('lead-phone').value = '';
  document.getElementById('lead-email').value = '';
  prependLeadRow(lead);
  await loadContacts();
}

function prependLeadRow(lead) {
  const list = document.getElementById('recent-leads');
  if (!list) return;
  const color = avatarColorFor(lead.id);
  const row = document.createElement('div');
  row.className = 'lead-row';
  row.innerHTML = `
    <div class="av" style="background:${color.bg};color:${color.cl};">${initials(lead.name)}</div>
    <div class="lead-info"><div class="lead-name">${escapeHtml(lead.name)}</div><div class="lead-sub">${escapeHtml(lead.phone)}</div></div>
    <span class="tag tag-amber">New</span>`;
  list.prepend(row);
}

// ===================== REVENUE =====================

async function loadRevenue() {
  const stats = await fetch('/api/revenue-stats').then(x => x.json());

  document.getElementById('rev-forecasted').textContent = formatMoney(stats.forecastedCommission);
  document.getElementById('rev-forecasted-delta').textContent = `${stats.closedDealsCount} won + ${stats.underContractCount} under contract`;
  document.getElementById('rev-won').textContent = formatMoney(stats.wonCommission);
  document.getElementById('rev-won-delta').textContent = `${stats.closedDealsCount} deal${stats.closedDealsCount === 1 ? '' : 's'} closed`;
  document.getElementById('rev-avg').textContent = formatMoney(Math.round(stats.avgCommission));
  document.getElementById('rev-avg-delta').textContent = `${(stats.commissionRate * 100).toFixed(1)}% commission rate`;

  const sourceContainer = document.getElementById('rev-by-source');
  const sourceColors = { Instagram: { bg: '#f5f3ff', cl: '#6d28d9' }, Facebook: { bg: '#eff6ff', cl: '#1d4ed8' }, TikTok: { bg: '#f1f5f9', cl: '#334155' }, 'Missed Call': { bg: '#fef2f2', cl: '#b91c1c' }, Unattributed: { bg: '#f1f5f9', cl: '#64748b' }, Referral: { bg: '#f0fdf4', cl: '#059669' }, Website: { bg: '#eff6ff', cl: '#2563eb' } };
  const entries = Object.entries(stats.sourceRevenue || {});

  if (entries.length === 0) {
    sourceContainer.innerHTML = '<div style="color:#94a3b8;font-size:12.5px;padding:14px;grid-column:1/-1;">No closed deals yet — revenue by source will show up here once a property is marked Sold.</div>';
    return;
  }

  sourceContainer.innerHTML = entries.map(([source, amount]) => {
    const color = sourceColors[source] || { bg: '#f1f5f9', cl: '#64748b' };
    return `
      <div style="text-align:center;padding:14px 10px;border:1px solid #f1f5f9;border-radius:8px;">
        <div class="av" style="margin:0 auto 8px;background:${color.bg};color:${color.cl};width:36px;height:36px;">${source.slice(0, 2).toUpperCase()}</div>
        <div style="font-size:12px;font-weight:700;color:#0f172a;">${escapeHtml(source)}</div>
        <div style="font-size:14px;font-weight:700;color:#2563eb;margin-top:4px;">${formatMoney(Math.round(amount))}</div>
      </div>`;
  }).join('');
}

let revChartInst = null;
async function initRevChart() {
  if (!goals.monthlyRevenueGoal) goals = await fetch('/api/goals').then(x => x.json());
  const history = await fetch('/api/revenue-history?months=8').then(x => x.json());
  await loadRevenue();

  const ctx = document.getElementById('revChart');
  if (!ctx) return;
  if (revChartInst) revChartInst.destroy();

  const goalAmount = goals.monthlyRevenueGoal || 50000;

  revChartInst = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: history.map(m => m.label),
      datasets: [
        { label: 'Revenue', data: history.map(m => m.commission), backgroundColor: '#2563eb', borderRadius: 5, borderSkipped: false },
        { label: 'Goal', data: Array(history.length).fill(goalAmount), type: 'line', borderColor: '#cbd5e1', borderDash: [5, 3], borderWidth: 2, pointRadius: 0, fill: false }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => formatMoney(Math.round(c.raw)) } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 11, family: 'Inter' }, color: '#94a3b8' } },
        y: { grid: { color: 'rgba(0,0,0,0.04)' }, ticks: { font: { size: 11, family: 'Inter' }, color: '#94a3b8', callback: v => '$' + (v / 1000) + 'K' } }
      }
    }
  });
}

// ===================== PROPERTIES =====================

// ===================== DOCUMENT CHECKLIST =====================
// Per-property paperwork tracking — disclosure, inspection, offer,
// appraisal, closing docs, plus any custom one-off items. Click a
// status pill to cycle it forward; click again past "signed" to loop
// back to "not started."

const DOC_STATUS_CYCLE = ['not_started', 'sent', 'received', 'signed'];
const DOC_STATUS_LABEL = { not_started: 'Not started', sent: 'Sent', received: 'Received', signed: 'Signed' };

function renderDocumentChecklist(property) {
  const docs = property.documents || [];
  const total = docs.length;
  const signedCount = docs.filter(d => d.status === 'signed').length;
  const pct = total > 0 ? Math.round((signedCount / total) * 100) : 0;

  return `
    <div class="clients-lbl" style="margin-top:14px;">Paperwork — ${signedCount}/${total} complete</div>
    <div class="doc-progress-bar"><div class="doc-progress-fill" style="width:${pct}%;"></div></div>
    ${docs.map(d => `
      <div class="doc-row">
        <div class="doc-lbl">${escapeHtml(d.label)}${d.custom ? '<span class="custom-mark">custom</span>' : ''}</div>
        <div style="display:flex;align-items:center;gap:4px;">
          <button class="doc-status-pill ${d.status}" onclick="cycleDocumentStatus('${property.id}', '${d.id}', '${d.status}')">${DOC_STATUS_LABEL[d.status]}</button>
          ${d.custom ? `<button class="doc-delete-btn" onclick="event.stopPropagation(); confirmDeleteDocument('${property.id}', '${d.id}', '${escapeHtml(d.label).replace(/'/g, "\\'")}')" title="Remove"><i class="ti ti-x"></i></button>` : ''}
        </div>
      </div>
    `).join('')}
    <div class="doc-add-row">
      <input type="text" id="doc-add-input-${property.id}" placeholder="Add a custom item..." onkeydown="if(event.key==='Enter') addCustomDocumentItem('${property.id}')" />
      <button class="btn" style="font-size:11px;padding:6px 10px;" onclick="addCustomDocumentItem('${property.id}')"><i class="ti ti-plus"></i></button>
    </div>
  `;
}

async function cycleDocumentStatus(propertyId, documentId, currentStatus) {
  const idx = DOC_STATUS_CYCLE.indexOf(currentStatus);
  const nextStatus = DOC_STATUS_CYCLE[(idx + 1) % DOC_STATUS_CYCLE.length];

  await fetch(`/api/properties/${propertyId}/documents/${documentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: nextStatus }),
  });
  await loadProperties();
}

async function addCustomDocumentItem(propertyId) {
  const input = document.getElementById(`doc-add-input-${propertyId}`);
  const label = input.value.trim();
  if (!label) return;

  await fetch(`/api/properties/${propertyId}/documents`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ label }),
  });
  toast('Item added');
  await loadProperties();
}

async function confirmDeleteDocument(propertyId, documentId, label) {
  const sure = confirm(`Remove "${label}" from this property's paperwork checklist?`);
  if (!sure) return;

  await fetch(`/api/properties/${propertyId}/documents/${documentId}`, { method: 'DELETE' });
  toast('Item removed');
  await loadProperties();
}

async function loadProperties() {
  await loadAllData();
  const grid = document.querySelector('#page-properties .prop-grid');
  if (!grid) return;

  const countEl = document.querySelector('#page-properties div[style*="font-size:13px"]');
  if (countEl) countEl.textContent = `${properties.length} active listings`;

  grid.innerHTML = properties.map(p => {
    const linkedLeads = (p.linkedLeads || []).map(lid => leads.find(l => l.id === lid)).filter(Boolean);
    return `
      <div class="prop-card">
        <img class="prop-img" src="${escapeHtml(p.image || 'https://images.unsplash.com/photo-1568605114967-8130f3a36994?w=600&q=80')}" alt="${escapeHtml(p.address)}">
        <div class="prop-body">
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
            <div class="prop-addr">${escapeHtml(p.address)}</div>
            <button class="btn" style="font-size:10px;padding:4px 8px;color:#b91c1c;border-color:#fecaca;flex-shrink:0;" onclick="confirmDeleteProperty('${p.id}', '${escapeHtml(p.address).replace(/'/g, "\\'")}')" title="Delete property">
              <i class="ti ti-trash"></i>
            </button>
          </div>
          <div class="prop-price">${formatMoney(p.price)}</div>
          <div class="prop-meta">
            <span class="tag ${p.status === 'For sale' ? 'tag-green' : 'tag-amber'}">${escapeHtml(p.status)}</span>
            <span class="tag tag-slate">${p.beds} bed · ${p.baths} bath</span>
            <span class="tag tag-slate">${Number(p.sqft).toLocaleString()} sqft</span>
          </div>
          <div class="clients-lbl">Interested clients</div>
          ${linkedLeads.map(l => {
            const color = avatarColorFor(l.id);
            const menuId = `client-menu-${p.id}-${l.id}`;
            return `
            <div class="client-row">
              <div style="display:flex;align-items:center;gap:8px;flex:1;cursor:pointer;min-width:0;" onclick="nav('messages', document.querySelector('[onclick*=messages]')); setTimeout(()=>openMessagesThread('${l.id}'), 50);">
                <div class="cav" style="background:${color.bg};color:${color.cl};">${initials(l.name)}</div>
                <div style="min-width:0;"><div class="cname">${escapeHtml(l.name)}</div><div class="csub">${escapeHtml(l.status)} · ${timeAgo(l.createdAt)}</div></div>
              </div>
              <button class="client-row-menu-btn" onclick="event.stopPropagation(); toggleClientRowMenu('${menuId}')" title="Options">
                <i class="ti ti-dots"></i>
              </button>
              <div class="client-row-dropdown" id="${menuId}">
                <div class="client-row-dropdown-label">Change status</div>
                ${Object.keys(STATUS_TAG_CLASS).map(s => `
                  <button class="client-row-status-option" onclick="event.stopPropagation(); updateClientStatusFromProperty('${l.id}', '${s}', '${menuId}')">${s === l.status ? '✓' : ''} ${escapeHtml(s)}</button>
                `).join('')}
                <div class="client-row-dropdown-divider"></div>
                <button class="client-row-dropdown-item" onclick="event.stopPropagation(); removeClientFromProperty('${l.id}', '${p.id}', '${menuId}')">
                  <i class="ti ti-unlink"></i> Remove from this property
                </button>
                <button class="client-row-dropdown-item danger" onclick="event.stopPropagation(); confirmDeleteClient('${l.id}', '${escapeHtml(l.name).replace(/'/g, "\\'")}', '${menuId}')">
                  <i class="ti ti-trash"></i> Delete client
                </button>
              </div>
            </div>`;
          }).join('') || '<div style="color:#94a3b8;font-size:11.5px;">No interested clients yet.</div>'}

          ${renderDocumentChecklist(p)}
        </div>
      </div>`;
  }).join('') || '<div style="color:#94a3b8;font-size:13px;padding:20px;">No properties yet.</div>';
}

// ===================== CLIENTS =====================
// A dedicated client-first view (separate from the Contacts table) —
// card grid like Properties, click a client to see status, linked
// properties, notes, and activity all in one place.

let activeClientDetailId = null;

async function loadClients() {
  await loadAllData();
  const grid = document.getElementById('clients-grid');
  const countLbl = document.getElementById('clients-count-lbl');
  if (!grid) return;

  const statusFilter = document.getElementById('clients-status-filter').value;
  const filtered = statusFilter ? leads.filter(l => l.status === statusFilter) : leads;

  countLbl.textContent = `${filtered.length} client${filtered.length === 1 ? '' : 's'}${statusFilter ? ' · ' + statusFilter : ''}`;

  if (filtered.length === 0) {
    grid.innerHTML = '<div style="color:#94a3b8;font-size:13px;padding:20px;">No clients match this filter.</div>';
    return;
  }

  grid.innerHTML = filtered.map(l => {
    const color = avatarColorFor(l.id);
    const linkedProps = (l.linkedProperties || []).map(pid => properties.find(p => p.id === pid)).filter(Boolean);
    const lastMsg = (l.messages || []).length ? l.messages[l.messages.length - 1] : null;
    const lastContact = lastMsg ? timeAgo(lastMsg.timestamp) : timeAgo(l.createdAt);
    return `
      <div class="prop-card" style="cursor:pointer;" onclick="openClientDetailModal('${l.id}')">
        <div style="height:90px;background:${color.bg};display:flex;align-items:center;justify-content:center;">
          <div class="av" style="background:#fff;color:${color.cl};width:46px;height:46px;font-size:16px;">${initials(l.name)}</div>
        </div>
        <div class="prop-body">
          <div class="prop-addr">${escapeHtml(l.name)}</div>
          <div style="font-size:12px;color:#64748b;margin-bottom:8px;">${escapeHtml(l.phone)} · last contact ${lastContact}</div>
          <div class="prop-meta">
            <span class="tag ${STATUS_TAG_CLASS[l.status] || 'tag-slate'}">${escapeHtml(l.status)}</span>
            <span class="tag ${SOURCE_TAG_CLASS[l.source] || 'tag-slate'}">${escapeHtml(l.source)}</span>
          </div>
          <div class="clients-lbl">Linked properties</div>
          ${linkedProps.map(p => `
            <div class="client-row">
              <div class="cav" style="background:#eff6ff;color:#1d4ed8;"><i class="ti ti-building-estate" style="font-size:13px;"></i></div>
              <div><div class="cname">${escapeHtml(p.address)}</div><div class="csub">${formatMoney(p.price)}</div></div>
            </div>`).join('') || '<div style="color:#94a3b8;font-size:11.5px;">No linked properties.</div>'}
        </div>
      </div>`;
  }).join('');
}

function openClientDetailModal(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;
  activeClientDetailId = leadId;

  const color = avatarColorFor(lead.id);
  document.getElementById('cd-avatar').textContent = initials(lead.name);
  document.getElementById('cd-avatar').style.background = color.bg;
  document.getElementById('cd-avatar').style.color = color.cl;
  document.getElementById('cd-name').textContent = lead.name;
  document.getElementById('cd-meta').textContent = `${lead.phone} · ${lead.email || 'no email'}`;
  document.getElementById('cd-status-select').value = lead.status;
  document.getElementById('cd-notes').value = lead.notes || '';

  const linkedProps = (lead.linkedProperties || []).map(pid => properties.find(p => p.id === pid)).filter(Boolean);
  document.getElementById('cd-properties').innerHTML = linkedProps.map(p => `
    <div class="client-row">
      <div class="cav" style="background:#eff6ff;color:#1d4ed8;"><i class="ti ti-building-estate" style="font-size:13px;"></i></div>
      <div><div class="cname">${escapeHtml(p.address)}</div><div class="csub">${formatMoney(p.price)} · ${escapeHtml(p.status)}</div></div>
    </div>`).join('') || '<div style="color:#94a3b8;font-size:11.5px;">No linked properties.</div>';

  const activity = (lead.activityLog || []).slice().reverse();
  document.getElementById('cd-activity').innerHTML = activity.map(a => `
    <div style="padding:5px 0;border-bottom:1px solid #f1f5f9;">${escapeHtml(a.text)}<div style="color:#94a3b8;font-size:10px;margin-top:1px;">${timeAgo(a.timestamp)}</div></div>
  `).join('') || '<div style="color:#94a3b8;">No activity yet.</div>';

  document.getElementById('client-detail-modal').classList.add('open');
}

function closeClientDetailModal() {
  document.getElementById('client-detail-modal').classList.remove('open');
  activeClientDetailId = null;
}

async function updateClientStatus() {
  if (!activeClientDetailId) return;
  const status = document.getElementById('cd-status-select').value;
  await fetch(`/api/leads/${activeClientDetailId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  toast('Status updated');
  await loadClients();
}

async function saveClientNotes() {
  if (!activeClientDetailId) return;
  const notes = document.getElementById('cd-notes').value;
  await fetch(`/api/leads/${activeClientDetailId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ notes }),
  });
  toast('Notes saved');
}

// ===================== MESSAGES =====================

function getPlatformInfo(lead) {
  const source = (lead.source || '').toLowerCase();
  if (source.includes('instagram')) return { key: 'instagram', label: 'Instagram', iconClass: 'ti-brand-instagram', tagClass: 'tag-slate' };
  if (source.includes('tiktok')) return { key: 'tiktok', label: 'TikTok', iconClass: 'ti-brand-tiktok', tagClass: 'tag-slate' };
  if (source.includes('facebook')) return { key: 'facebook', label: 'Facebook', iconClass: 'ti-brand-facebook', tagClass: 'tag-blue' };
  return { key: 'sms', label: 'SMS', iconClass: 'ti-message-dots', tagClass: 'tag-slate' };
}

async function loadMessagesList() {
  await loadAllData();
  const list = document.querySelector('#page-messages .conv-list');
  if (!list) return;

  const filtered = activePlatformFilter === 'all'
    ? leads
    : leads.filter(l => getPlatformInfo(l).key === activePlatformFilter);

  const sorted = filtered.slice().sort((a, b) => {
    const aLast = (a.messages || []).length ? new Date(a.messages[a.messages.length - 1].timestamp) : new Date(a.createdAt);
    const bLast = (b.messages || []).length ? new Date(b.messages[b.messages.length - 1].timestamp) : new Date(b.createdAt);
    return bLast - aLast;
  });

  list.innerHTML = sorted.map(l => {
    const platform = getPlatformInfo(l);
    const messages = l.messages || [];
    const last = messages.length ? messages[messages.length - 1] : null;
    const preview = last ? `${last.sender === 'bot' ? 'Bot: ' : ''}${last.text}` : 'No messages yet';
    const hasUnread = last && last.sender === 'lead';
    return `
      <div class="ci ${l.id === activeConvLeadId ? 'active' : ''}" onclick="openMessagesThread('${l.id}')">
        <div class="ci-name">${escapeHtml(l.name)} ${hasUnread ? '<span class="undot"></span>' : ''}<span class="ci-time">${timeAgo(last ? last.timestamp : l.createdAt)}</span></div>
        <div class="ci-prev">${escapeHtml(preview.slice(0, 40))}${preview.length > 40 ? '…' : ''}</div>
        <div style="margin-top:4px;"><span class="tag ${platform.tagClass}" style="font-size:10px;"><i class="ti ${platform.iconClass}" style="font-size:10px;"></i> ${platform.label}</span></div>
      </div>`;
  }).join('') || '<div style="color:#94a3b8;font-size:12.5px;padding:16px;">No conversations match this filter.</div>';

  if (!activeConvLeadId && sorted.length > 0) {
    openMessagesThread(sorted[0].id);
  } else if (activeConvLeadId) {
    renderMessageThread(activeConvLeadId);
  }
}

function openMessagesThread(leadId) {
  activeConvLeadId = leadId;
  document.querySelectorAll('.ci').forEach(c => c.classList.remove('active'));
  const matchingRow = Array.from(document.querySelectorAll('.ci')).find(el => el.getAttribute('onclick')?.includes(leadId));
  if (matchingRow) matchingRow.classList.add('active');
  renderMessageThread(leadId);
}

function renderMessageThread(leadId) {
  const lead = leads.find(l => l.id === leadId);
  if (!lead) return;
  const platform = getPlatformInfo(lead);
  const color = avatarColorFor(lead.id);
  const hasBeenContacted = (lead.messages || []).length > 0;

  document.getElementById('chat-av').textContent = initials(lead.name);
  document.getElementById('chat-av').style.background = color.bg;
  document.getElementById('chat-av').style.color = color.cl;
  document.getElementById('chat-name').textContent = lead.name;
  const isTakenOver = takenOverLeadIds.has(leadId);
  const pillHtml = isTakenOver
    ? '<span class="bot-pill" style="background:#fef2f2;color:#b91c1c;">You</span>'
    : '<span class="bot-pill">Bot handling</span>';
  document.getElementById('chat-sub').innerHTML = `
    <i class="ti ${platform.iconClass}" style="font-size:11px;"></i>
    ${platform.label} · ${escapeHtml(lead.phone)}
    ${pillHtml}`;

  const msgs = document.getElementById('chat-msgs');
  msgs.innerHTML = '';
  (lead.messages || []).forEach(m => appendMsg(msgs, m.sender === 'bot' ? 'bot' : 'client', m.text, formatMsgTime(m.timestamp)));
  msgs.scrollTop = msgs.scrollHeight;

  const inp = document.getElementById('chat-input');
  inp.placeholder = isTakenOver
    ? 'Type your message…'
    : (hasBeenContacted ? "Type a reply (simulates the lead texting back)…" : "Click 'Send inquiry' below to start this conversation…");
}

function formatMsgTime(iso) {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function appendMsg(container, role, text, time, status) {
  const wrap = document.createElement('div');
  if (role === 'bot') {
    wrap.innerHTML = `<div class="bot-lbl"><i class="ti ti-robot"></i> Bot</div>
      <div class="bub bot">${escapeHtml(text)}</div>
      <div class="bub-meta">${time}${status ? ' · <span style="color:#059669;">' + status + '</span>' : ''}</div>`;
  } else {
    wrap.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;';
    wrap.innerHTML = `<div class="bub client">${escapeHtml(text)}</div><div class="bub-meta r">${time}</div>`;
  }
  container.appendChild(wrap);
}

// sendMsg() now actually simulates the LEAD replying (not the agent),
// since that's what triggers the real bot's intent detection. The
// "Take over" button is what switches this to agent-authored messages.
// Tracks which lead IDs the agent has manually taken over (per-conversation,
// not global) — taking over one chat should not silence the bot everywhere.
const takenOverLeadIds = new Set();

async function sendMsg() {
  const inp = document.getElementById('chat-input');
  const text = inp.value.trim();
  if (!text || !activeConvLeadId) return;
  inp.value = '';

  const lead = leads.find(l => l.id === activeConvLeadId);
  if (!lead) return;

  if (!(lead.messages || []).length) {
    return toast("Click 'Send inquiry' first to start this conversation");
  }

  if (takenOverLeadIds.has(activeConvLeadId)) {
    // Agent is typing as themselves for THIS lead — no bot auto-response should fire.
    const msgs = document.getElementById('chat-msgs');
    appendMsg(msgs, 'bot', text, formatMsgTime(new Date().toISOString()), 'Sent by you');
    msgs.scrollTop = msgs.scrollHeight;
    return;
  }

  const msgs = document.getElementById('chat-msgs');
  appendMsg(msgs, 'client', text, formatMsgTime(new Date().toISOString()));
  msgs.scrollTop = msgs.scrollHeight;

  await fetch(`/api/leads/${activeConvLeadId}/simulate-reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  await loadMessagesList();
}

function takeOver() {
  if (!activeConvLeadId) return;
  takenOverLeadIds.add(activeConvLeadId);
  const sub = document.getElementById('chat-sub');
  sub.innerHTML = sub.innerHTML.replace('<span class="bot-pill">Bot handling</span>', '<span class="bot-pill" style="background:#fef2f2;color:#b91c1c;">You</span>');
  document.getElementById('chat-input').placeholder = 'Type your message…';
  toast("You've taken over this conversation");
}

function toggleBot() {
  const t = document.getElementById('bot-toggle');
  const l = document.getElementById('bot-status-lbl');
  const isOn = t.classList.contains('on');
  t.className = 'toggle ' + (isOn ? 'off' : 'on');
  l.textContent = isOn ? 'Off' : 'Active';
  l.style.color = isOn ? '#94a3b8' : '#059669';
  toast('Bot ' + (isOn ? 'paused' : 'activated'));
}

function switchPlatform(el) {
  document.querySelectorAll('.pt').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  const label = el.textContent.trim().toLowerCase();
  if (label.includes('facebook')) activePlatformFilter = 'facebook';
  else if (label.includes('tiktok')) activePlatformFilter = 'tiktok';
  else if (label.includes('instagram')) activePlatformFilter = 'instagram';
  else activePlatformFilter = 'all';
  loadMessagesList();
}

// Buttons to actually contact a lead or simulate a missed call — these
// reuse the existing chat-hdr area rather than adding new UI elements,
// since they're triggered from the lead's row in Contacts instead.
async function contactLead(leadId) {
  await fetch(`/api/leads/${leadId}/contact`, { method: 'POST' });
  toast('Inquiry reply sent');
  await loadMessagesList();
  await loadContacts();
}

async function simulateMissedCall(leadId) {
  await fetch(`/api/leads/${leadId}/missed-call`, { method: 'POST' });
  toast('Missed-call text-back sent');
  await loadMessagesList();
  await loadContacts();
}

// ===================== BOT DEMO =====================
// Unchanged — this stays a scripted walkthrough on purpose (no setup
// required to show someone how the bot generally behaves).

const scenarios = {
  'missed-call': {
    header: 'Bot → (305) 847-2291 — SMS (Missed Call)',
    showBanner: true,
    messages: [
      { role: 'bot', text: "Hi! I just missed your call to HomeLead Real Estate. I'm the AI assistant. Are you looking to buy, sell, or have questions about a property?", time: '10:03 AM' }
    ],
    replies: [
      "Great! Could you share a bit more — are you looking in a specific area or price range? I can pull up everything that matches.",
      "We have listings from $540K in Pasadena to $1.24M in Cupertino. What's your budget range?",
      "I can get you scheduled right away. What days work best — weekends or weekdays?",
      "8480 Nowlin Rd is listed at $1,240,000 — 4-bed 3-bath, 2,850 sqft. Roof replaced 2021. Would you like to schedule a showing?"
    ]
  },
  instagram: {
    header: 'Bot → @jenniferr.home — Instagram DM',
    showBanner: false,
    messages: [
      { role: 'client', text: "Hey! I saw your post about the house on Poplar Dr, is it still available?", time: '2:14 PM' },
      { role: 'bot', text: "Hey! Yes, 3890 Poplar Dr in Santa Clara is still available at $890,000. Gorgeous 3-bed 2-bath with a pool and updated kitchen. Want to schedule a private showing?", time: '2:14 PM' }
    ],
    replies: [
      "Awesome! Let's get you booked. Are you free this Saturday or Sunday? I can set up a 45-minute private tour.",
      "3890 Poplar Dr is 2,100 sqft — open floor plan, renovated kitchen, private backyard pool. Want to see it in person?",
      "Our agent Morris can discuss pricing at the showing — there may be some flexibility. Want to book that?",
      "I can send you the full photo gallery and virtual tour link! What's your email? Also happy to book a showing anytime."
    ]
  },
  showing: {
    header: 'Bot → Floyd Richards — SMS (Showing Request)',
    showBanner: false,
    messages: [
      { role: 'bot', text: "Hi Floyd! Morris asked me to follow up on your interest in 8480 Nowlin Rd. Are you still looking to schedule a showing?", time: '9:00 AM' },
      { role: 'client', text: "Yes! I'm very interested. Can we do this weekend?", time: '9:05 AM' },
      { role: 'bot', text: "I have two slots open:\n• Saturday June 28 at 10:00 AM\n• Sunday June 29 at 2:00 PM\nWhich works better?", time: '9:05 AM' }
    ],
    replies: [
      "Showing confirmed for Saturday June 28 at 10:00 AM at 8480 Nowlin Rd. Morris will meet you there. You'll get a reminder 24 hrs before!",
      "Sunday at 2 PM confirmed for June 29 at 8480 Nowlin Rd. Morris will be there. See you then!",
      "No problem! Morris also has Saturday June 28 at 8:30 AM available. Would that work?",
      "Of course! I have Saturday July 5 at 10 AM or 1 PM available. Which do you prefer?"
    ]
  }
};

let currentScenario = null;
let demoMsgs = [];
let replyIndex = 0;

function loadScenario(key, btn) {
  document.querySelectorAll('.scenario-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  currentScenario = key;
  replyIndex = 0;
  const s = scenarios[key];
  document.getElementById('demo-hdr-name').textContent = s.header;
  const banner = document.getElementById('missed-call-banner');
  if (banner) banner.style.display = s.showBanner ? 'flex' : 'none';
  demoMsgs = [...s.messages];
  renderDemoMsgs();
}

function renderDemoMsgs() {
  const container = document.getElementById('demo-msgs');
  container.innerHTML = '';
  demoMsgs.forEach(m => {
    const wrap = document.createElement('div');
    if (m.role === 'bot') {
      wrap.innerHTML = `<div class="bot-lbl"><i class="ti ti-robot"></i> Bot</div>
        <div class="bub bot" style="white-space:pre-line;">${m.text}</div>
        <div class="bub-meta">${m.time}</div>`;
    } else {
      wrap.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;';
      wrap.innerHTML = `<div class="bub client">${m.text}</div><div class="bub-meta r">${m.time}</div>`;
    }
    container.appendChild(wrap);
  });
  container.scrollTop = container.scrollHeight;
}

function demoReply() {
  const inp = document.getElementById('demo-input');
  const text = inp.value.trim();
  if (!text || !currentScenario) return;
  inp.value = '';
  const now = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  demoMsgs.push({ role: 'client', text, time: now });
  renderDemoMsgs();
  const container = document.getElementById('demo-msgs');
  setTimeout(() => {
    const ty = document.createElement('div');
    ty.className = 'typing-indicator';
    ty.id = 'typing-el';
    ty.innerHTML = '<span></span><span></span><span></span>';
    container.appendChild(ty);
    container.scrollTop = container.scrollHeight;
  }, 350);
  setTimeout(() => {
    const ty = document.getElementById('typing-el');
    if (ty) ty.remove();
    const replies = scenarios[currentScenario].replies;
    const reply = replies[replyIndex % replies.length];
    replyIndex++;
    const t2 = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    demoMsgs.push({ role: 'bot', text: reply, time: t2 });
    renderDemoMsgs();
  }, 1800);
}

function restartDemo() {
  replyIndex = 0;
  if (currentScenario) loadScenario(currentScenario, null);
}

// ===================== CONTACTS =====================

async function loadContacts() {
  await loadAllData();
  const tbody = document.getElementById('contacts-tbody');
  if (!tbody) return;

  tbody.innerHTML = leads.map(l => {
    const color = avatarColorFor(l.id);
    const srcClass = SOURCE_TAG_CLASS[l.source] || 'tag-slate';
    const stClass = STATUS_TAG_CLASS[l.status] || 'tag-slate';
    const lastMsg = (l.messages || []).length ? l.messages[l.messages.length - 1] : null;
    const lastContact = lastMsg ? timeAgo(lastMsg.timestamp) : timeAgo(l.createdAt);
    return `<tr style="cursor:pointer;" onclick="nav('messages', document.querySelector('[onclick*=messages]')); setTimeout(()=>openMessagesThread('${l.id}'), 50);">
      <td><div style="display:flex;align-items:center;gap:8px;">
        <div class="av" style="background:${color.bg};color:${color.cl};width:28px;height:28px;font-size:10px;flex-shrink:0;">${initials(l.name)}</div>
        ${escapeHtml(l.name)}
      </div></td>
      <td>${escapeHtml(l.phone)}</td>
      <td>${escapeHtml(l.email) || '—'}</td>
      <td><span class="tag ${srcClass}">${escapeHtml(l.source)}</span></td>
      <td><span class="tag ${stClass}">${escapeHtml(l.status)}</span></td>
      <td>${lastContact}</td>
    </tr>`;
  }).join('') || '<tr><td colspan="6" style="text-align:center;color:#94a3b8;padding:24px;">No contacts yet.</td></tr>';
}

// ===================== CALENDAR =====================

// ===================== CALENDAR GRID =====================

let calendarCursor = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1));

function isSameDay(a, b) {
  // Compare using UTC components, not local time. Reminders are stored
  // as UTC timestamps; comparing by local date can shift an event onto
  // the wrong calendar day depending on the browser's timezone,
  // especially for times near midnight.
  return a.getUTCFullYear() === b.getUTCFullYear() && a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() === b.getUTCDate();
}

function eventsForDay(day) {
  const events = [];
  reminders.forEach(r => { if (isSameDay(new Date(r.date), day)) events.push(r); });
  return events;
}

function renderCalendarGrid() {
  const grid = document.getElementById('cal-grid');
  const monthLabel = document.getElementById('cal-month-lbl');
  if (!grid) return;

  const year = calendarCursor.getUTCFullYear();
  const month = calendarCursor.getUTCMonth();
  monthLabel.textContent = calendarCursor.toLocaleString('default', { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const startDay = firstOfMonth.getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const today = new Date();

  // Keep the weekday header row (already in the static HTML) and only
  // replace the day cells that come after it.
  const existingHeaders = Array.from(grid.querySelectorAll('.cdh'));
  grid.innerHTML = '';
  existingHeaders.forEach(h => grid.appendChild(h));

  for (let i = 0; i < startDay; i++) {
    const blank = document.createElement('div');
    blank.className = 'cd';
    grid.appendChild(blank);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    // Built in UTC so this cell's date consistently represents "this
    // calendar day" no matter what timezone the browser is in — matches
    // how isSameDay() and reminder timestamps are compared.
    const cellDate = new Date(Date.UTC(year, month, day));
    const events = eventsForDay(cellDate);
    const isToday = isSameDay(cellDate, today);
    const cell = document.createElement('div');
    cell.className = 'cd cur' + (isToday ? ' today' : '') + (events.length ? ' dot' : '');
    cell.textContent = day;
    cell.onclick = () => openDayDetailModal(cellDate.toISOString());
    grid.appendChild(cell);
  }
}

function shiftCalendarMonth(delta) {
  calendarCursor = new Date(Date.UTC(calendarCursor.getUTCFullYear(), calendarCursor.getUTCMonth() + delta, 1));
  renderCalendarGrid();
}

function openDayDetailModal(isoDate) {
  const day = new Date(isoDate);
  const events = eventsForDay(day);

  document.getElementById('day-detail-title').textContent = day.toLocaleDateString('default', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  document.getElementById('day-detail-sub').textContent = events.length ? `${events.length} item${events.length === 1 ? '' : 's'} scheduled` : 'Nothing scheduled this day';

  const typeTagClass = { showing: 'tag-blue', call: 'tag-purple', contract: 'tag-green', event: 'tag-red', bot_followup: 'tag-blue', general: 'tag-slate' };
  const typeLabel = { showing: 'Showing', call: 'Call', contract: 'Contract', event: 'Event', bot_followup: 'Bot active', general: 'Reminder' };

  const list = document.getElementById('day-detail-list');
  list.innerHTML = events.map(r => {
    const lead = r.linkedLeadId ? leads.find(l => l.id === r.linkedLeadId) : null;
    const property = r.linkedPropertyId ? properties.find(p => p.id === r.linkedPropertyId) : null;
    const sub = [lead?.name, property?.address].filter(Boolean).join(' · ');
    const time = new Date(r.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `
      <div class="rem-item">
        <div class="rem-time">${r.completed ? 'Done' : time}</div>
        <div class="rem-dot" style="background:#2563eb;"></div>
        <div>
          <div class="rem-title">${escapeHtml(r.title)}</div>
          <div class="rem-sub">${escapeHtml(sub || 'No link')}</div>
          <span class="tag ${typeTagClass[r.type] || 'tag-slate'}" style="margin-top:5px;display:inline-flex;">${typeLabel[r.type] || r.type}</span>
          ${r.needsTimeConfirmation ? '<span class="tag tag-amber" style="margin-top:5px;margin-left:4px;display:inline-flex;"><i class="ti ti-clock-exclamation" style="font-size:10px;margin-right:3px;"></i> Confirm time</span>' : ''}
        </div>
      </div>`;
  }).join('') || '<div style="color:#94a3b8;font-size:12.5px;padding:12px 0;">Nothing scheduled this day.</div>';

  document.getElementById('day-detail-modal').classList.add('open');
}

function closeDayDetailModal() {
  document.getElementById('day-detail-modal').classList.remove('open');
}

// Tracks which day the "Today" reminder list is currently showing —
// starts on the real current day, but the arrows let you look at any
// other day without changing what "today" actually means elsewhere.
let reminderListCursor = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));

async function loadCalendar() {
  await loadAllData();
  renderCalendarGrid();
  renderReminderListForDay(reminderListCursor);
}

function renderReminderListForDay(day) {
  const list = document.getElementById('reminder-list');
  if (!list) return;

  const today = new Date();
  const isToday = isSameDay(day, today);

  // Heading reflects whichever day is currently selected — UTC, to stay
  // consistent with how the calendar grid and isSameDay() compare dates.
  // Numeric format (6/24/2026) since this sits in a small header area.
  const titleEl = document.getElementById('reminder-list-title');
  if (titleEl) {
    const dateLabel = day.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: '2-digit', timeZone: 'UTC' });
    titleEl.textContent = isToday ? `Today — ${dateLabel}` : dateLabel;
  }

  // Gray out / disable the "Today" button when already viewing today —
  // otherwise it can read as if it's claiming a different day IS today.
  const todayBtn = document.getElementById('reminder-today-btn');
  if (todayBtn) {
    todayBtn.disabled = isToday;
    todayBtn.style.opacity = isToday ? '0.5' : '1';
    todayBtn.style.cursor = isToday ? 'default' : 'pointer';
  }

  // Only show reminders that actually fall on the selected day, not
  // every reminder in the system — this section is a daily agenda you
  // can page through, not a full reminder dump.
  const daysReminders = reminders.filter(r => isSameDay(new Date(r.date), day));
  const sorted = daysReminders.slice().sort((a, b) => new Date(a.date) - new Date(b.date));
  const typeColors = { showing: '#2563eb', call: '#7c3aed', contract: '#059669', event: '#dc2626', bot_followup: '#94a3b8', general: '#64748b' };
  const typeTagClass = { showing: 'tag-blue', call: 'tag-purple', contract: 'tag-green', event: 'tag-red', bot_followup: 'tag-blue', general: 'tag-slate' };
  const typeLabel = { showing: 'Showing', call: 'Call', contract: 'Contract', event: 'Event', bot_followup: 'Bot active', general: 'Reminder' };

  list.innerHTML = sorted.map(r => {
    const lead = r.linkedLeadId ? leads.find(l => l.id === r.linkedLeadId) : null;
    const property = r.linkedPropertyId ? properties.find(p => p.id === r.linkedPropertyId) : null;
    const sub = [lead?.name, lead?.phone, property?.address].filter(Boolean).join(' · ');
    const time = new Date(r.date).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `
      <div class="rem-item">
        <div class="rem-time">${r.completed ? 'Done' : time}</div>
        <div class="rem-dot" style="background:${typeColors[r.type] || '#64748b'};"></div>
        <div>
          <div class="rem-title">${escapeHtml(r.title)}</div>
          <div class="rem-sub">${escapeHtml(sub || 'No link')}</div>
          <span class="tag ${typeTagClass[r.type] || 'tag-slate'}" style="margin-top:5px;display:inline-flex;">${typeLabel[r.type] || r.type}</span>
          ${r.needsTimeConfirmation ? '<span class="tag tag-amber" style="margin-top:5px;margin-left:4px;display:inline-flex;"><i class="ti ti-clock-exclamation" style="font-size:10px;margin-right:3px;"></i> Confirm time</span>' : ''}
        </div>
      </div>`;
  }).join('') || `<div style="color:#94a3b8;font-size:12.5px;padding:16px;">Nothing scheduled for ${isToday ? 'today' : 'this day'}.</div>`;
}

function shiftReminderListDay(delta) {
  reminderListCursor = new Date(Date.UTC(
    reminderListCursor.getUTCFullYear(),
    reminderListCursor.getUTCMonth(),
    reminderListCursor.getUTCDate() + delta
  ));
  renderReminderListForDay(reminderListCursor);
}

function jumpReminderListToToday() {
  const today = new Date();
  reminderListCursor = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  renderReminderListForDay(reminderListCursor);
}

async function addReminder() {
  const inp = document.getElementById('rem-input');
  const text = inp.value.trim();
  if (!text) return;

  await fetch('/api/reminders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: text, date: new Date().toISOString(), type: 'general' }),
  });
  inp.value = '';
  toast('Reminder added');
  await loadCalendar();
}

// ===================== SETTINGS =====================

function toggleSetting(el) {
  el.classList.toggle('on');
  el.classList.toggle('off');
}

async function confirmResetDemo() {
  const sure = confirm("Reset the demo? This deletes every client, property, and reminder you've added and restores the original starting data. This can't be undone.");
  if (!sure) return;

  await fetch('/api/reset-all', { method: 'POST' });
  toast('Demo reset — reloading…');
  setTimeout(() => location.reload(), 600);
}

// ===================== DEMO MODE BADGE (optional, non-visual-breaking) =====================

async function checkDemoMode() {
  try {
    const mode = await fetch('/api/demo-mode').then(x => x.json());
    if (mode.smsDemoMode) {
      console.log('[HomeLead] Running in demo mode — bot messages are logged to this server\'s terminal, not actually sent. Add Twilio/Resend keys to .env to send real messages.');
    }
  } catch (e) { /* non-critical */ }
}

// ===================== INIT =====================

window.addEventListener('DOMContentLoaded', async () => {
  checkDemoMode();
  await loadAllData();
  loadDashboard();
});
