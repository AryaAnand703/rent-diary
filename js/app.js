// RentDiary — Main Application Controller

import { store } from './storage.js';
import {
  escapeHtml,
  num,
  formatMoney,
  getCurrentMonthKey,
  getTodayIso,
  shiftMonthKey,
  formatMonthLabel,
  formatDate,
  buildWhatsAppUrl,
  computeBillNumbers,
  buildBillMessage,
  buildMonthlyReportMessage,
  renderBillInvoiceHtml,
  renderMonthlyReportPdfHtml,
  sanitizePhoneDigits,
  triggerDownload,
  isNewerVersion,
  setupDialogFallbacks,
  setupUserInvalidAria,
} from './utils.js';
import {
  buildBillPdfPayload,
  generateBillPdfBlob,
  buildMonthlyReportPdfPayload,
  generateMonthlyReportPdfBlob,
} from './pdf.js';
import {
  preparePdfOnlyFile,
  saveDoc,
  getDoc,
  deleteDoc,
  getAllDocs,
  clearAllDocs,
  formatBytes,
} from './docs.js';
import {
  getCurrentUser,
  hasAnyAccount,
  registerAccount,
  loginAccount,
  resetPasswordWithPin,
  logoutAccount,
} from './auth.js';
import {
  getCloudSession,
  getCloudMeta,
  setCloudMeta,
  isCloudSignedIn,
  cloudSignUp,
  cloudSignIn,
  cloudSignOut,
  pushDiaryToCloud,
  pullDiaryFromCloud,
  syncRentersTableToCloud,
  uploadDocToCloud,
  downloadDocFromCloud,
  deleteDocFromCloud,
} from './cloud.js';

const APP_VERSION = '1.5.0';
const UPDATE_REPO = 'AryaAnand703/rent-diary';

const state = {
  view: 'diary', // 'diary' | 'rooms' | 'renters' | 'reports' | 'settings'
  month: getCurrentMonthKey(),
  diaryFilter: 'all',
  diarySearch: '',
  roomFilter: 'all',
  roomsSearch: '',
  renterFilter: 'active',
  rentersSearch: '',
  waContext: null, // { type: 'bill' | 'report', billId?, reportMonth?, mode: 'bill' | 'reminder' | 'receipt' }
  pdfBillId: null,
  tenantDocDraft: { pdf: null }, // { meta, dataUrl?, pendingSave?, pendingRemove?, oldId? }
  viewingDoc: null,
  deferredInstallPrompt: null,
  updateInfo: null, // { latestTag, apkUrl, releaseUrl, notes, apkSize, swWaiting? }
  swRegistration: null,
  isManualUpdateCheck: false,
};

let toastTimer;

function $(selector, root = document) {
  return root.querySelector(selector);
}

function showToast(message) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function applyTheme(theme) {
  const root = document.documentElement;
  const mode = theme === 'dark' || theme === 'system' ? theme : 'light';
  if (mode === 'light' || mode === 'dark') {
    root.setAttribute('data-theme', mode);
  } else {
    root.removeAttribute('data-theme');
  }
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', mode === 'system' ? 'light dark' : mode);
  }
}

function openDialog(id) {
  const dlg = document.getElementById(id);
  if (dlg && !dlg.open) dlg.showModal();
  return dlg;
}

function closeDialog(id) {
  const dlg = document.getElementById(id);
  if (dlg && dlg.open) dlg.close();
}

function confirmAction({ title, message, okLabel = 'Confirm', danger = true }) {
  return new Promise((resolve) => {
    const dlg = $('#dialog-confirm');
    $('#dialog-confirm-title').textContent = title;
    $('#dialog-confirm-message').textContent = message;
    const okBtn = $('#dialog-confirm-ok');
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'btn btn-danger-solid' : 'btn btn-primary';
    dlg.returnValue = '';
    const onClose = () => {
      dlg.removeEventListener('close', onClose);
      const val = dlg.returnValue;
      dlg.returnValue = '';
      resolve(val === 'ok');
    };
    dlg.addEventListener('close', onClose);
    dlg.showModal();
  });
}

function updateHeader() {
  const settings = store.getSettings();
  $('#header-property-name').textContent = settings.propertyName || 'My Rent Diary';
  const quickBtnLabel = $('#header-quick-add-label');
  quickBtnLabel.textContent = state.view === 'rooms' ? 'Add Room' : 'New Bill';
  const offlineText = $('#offline-status-text');
  if (window.AndroidBridge) {
    offlineText.textContent = 'Offline Android App • Saved on phone';
  } else {
    offlineText.textContent = navigator.onLine
      ? 'Offline ready • Saved on phone'
      : 'Offline mode • Saved on phone';
  }
}

function updateMonthBars() {
  const current = getCurrentMonthKey();
  const label = formatMonthLabel(state.month);
  document.querySelectorAll('[data-month-label]').forEach((el) => {
    el.textContent = label;
  });
  document.querySelectorAll('[data-month-today]').forEach((btn) => {
    btn.hidden = state.month === current;
  });
}

function switchView(view) {
  state.view = view;
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${view}`);
  });
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    if (btn.dataset.nav === view) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  updateHeader();
  renderCurrentView();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function renderCurrentView() {
  updateHeader();
  updateMonthBars();
  if (state.view === 'diary') renderDiary();
  else if (state.view === 'rooms') renderRooms();
  else if (state.view === 'renters') renderRenters();
  else if (state.view === 'reports') renderReports();
  else if (state.view === 'settings') renderSettings();
}

function statusBadgeHtml(status) {
  const map = {
    paid: ['badge-paid', 'Paid'],
    partial: ['badge-partial', 'Partial'],
    pending: ['badge-pending', 'Pending'],
    unbilled: ['badge-unbilled', 'No Bill'],
    vacant: ['badge-vacant', 'Vacant'],
  };
  const [cls, text] = map[status] || ['badge-vacant', status];
  return `<span class="badge ${cls}">${text}</span>`;
}

// ---------- DIARY VIEW ----------
function renderDiary() {
  const settings = store.getSettings();
  const c = settings.currency || '₹';
  const rep = store.getMonthlyReport(state.month);
  const pct = rep.totalExpected > 0 ? Math.round((rep.totalCollected / rep.totalExpected) * 100) : 0;

  $('#diary-hero').innerHTML = `
    <div class="summary-hero">
      <div class="summary-hero-top">
        <div>
          <div class="summary-kicker">Collected &bull; ${escapeHtml(formatMonthLabel(state.month))}</div>
          <div class="summary-big tabular">${escapeHtml(formatMoney(rep.totalCollected, c))}</div>
        </div>
        <div class="summary-pct tabular">${pct}%</div>
      </div>
      <div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Monthly collection progress">
        <div class="progress-fill" style="width:${Math.min(100, pct)}%"></div>
      </div>
      <div class="summary-grid">
        <div class="summary-stat">
          <div class="summary-stat-label">Expected</div>
          <div class="summary-stat-value tabular">${escapeHtml(formatMoney(rep.totalExpected, c))}</div>
        </div>
        <div class="summary-stat">
          <div class="summary-stat-label">Pending</div>
          <div class="summary-stat-value tabular">${escapeHtml(formatMoney(rep.totalPending, c))}</div>
        </div>
        <div class="summary-stat">
          <div class="summary-stat-label">Rooms</div>
          <div class="summary-stat-value tabular">${rep.counts.occupied}/${rep.counts.totalRooms}</div>
        </div>
      </div>
      <div class="summary-pills">
        <span class="hero-pill">${rep.counts.paid} Paid</span>
        <span class="hero-pill">${rep.counts.partial} Partial</span>
        <span class="hero-pill">${rep.counts.pending} Pending</span>
        ${rep.counts.unbilled > 0 ? `<span class="hero-pill">${rep.counts.unbilled} Not billed</span>` : ''}
        <span class="hero-pill">${rep.counts.vacant} Vacant</span>
      </div>
    </div>
  `;

  const autofillBtn = $('#btn-autofill-month');
  autofillBtn.hidden = rep.counts.unbilled === 0;
  if (rep.counts.unbilled > 0) {
    autofillBtn.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
      Auto-fill ${rep.counts.unbilled} Room${rep.counts.unbilled > 1 ? 's' : ''}
    `;
  }

  const listEl = $('#diary-list');

  if (rep.counts.totalRooms === 0 && rep.rows.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
        </div>
        <h3>Start Your Room Rent Diary</h3>
        <p>Add your first room &amp; renter to create monthly bills and send WhatsApp reminders — saved privately on your phone.</p>
        <div class="action-row" style="justify-content:center;">
          <button type="button" class="btn btn-primary" data-action="new-room">Add First Room</button>
          <button type="button" class="btn btn-soft" data-action="load-sample">Try Demo Rooms</button>
        </div>
      </div>
    `;
    return;
  }

  const q = state.diarySearch.trim().toLowerCase();
  const filtered = rep.rows.filter((row) => {
    if (state.diaryFilter !== 'all' && row.status !== state.diaryFilter) return false;
    if (!q) return true;
    return (
      row.roomNumber.toLowerCase().includes(q) ||
      row.tenantName.toLowerCase().includes(q) ||
      (row.tenantPhone || '').toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <h3>No matching entries</h3>
        <p>Try clearing your search or choosing another status filter.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = filtered
    .map((row) => {
      const b = row.bill;
      if (b) {
        const parts = [`<span>Rent <strong>${escapeHtml(formatMoney(row.baseRent, c))}</strong></span>`];
        if (row.elecAmount > 0 || row.elecUnits > 0) {
          parts.push(
            `<span>Elec <strong>${escapeHtml(formatMoney(row.elecAmount, c))}</strong>${row.elecUnits > 0 ? ` (${row.elecUnits}u)` : ''}</span>`
          );
        }
        if (row.waterCharge > 0) parts.push(`<span>Water <strong>${escapeHtml(formatMoney(row.waterCharge, c))}</strong></span>`);
        if (row.otherCharge > 0) {
          parts.push(`<span>${escapeHtml(b.otherLabel || 'Other')} <strong>${escapeHtml(formatMoney(row.otherCharge, c))}</strong></span>`);
        }
        if (row.prevDue > 0) parts.push(`<span>Prev Due <strong>${escapeHtml(formatMoney(row.prevDue, c))}</strong></span>`);
        if (row.discount > 0) parts.push(`<span>Disc. <strong>-${escapeHtml(formatMoney(row.discount, c))}</strong></span>`);

        const amtSub =
          row.status === 'paid'
            ? b.paidDate
              ? `Paid ${escapeHtml(formatDate(b.paidDate))}`
              : 'Paid in full'
            : row.paidAmount > 0
              ? `Paid ${escapeHtml(formatMoney(row.paidAmount, c))} • Due ${escapeHtml(formatMoney(row.balance, c))}`
              : `Due ${escapeHtml(formatMoney(row.balance, c))}`;

        return `
          <article class="item-card status-${row.status}">
            <div class="item-top">
              <div class="item-identity">
                <div class="room-badge">${escapeHtml(row.roomNumber)}</div>
                <div class="item-title-block">
                  <div class="item-title">
                    <span>${escapeHtml(row.tenantName)}</span>
                    ${statusBadgeHtml(row.status)}
                  </div>
                  <div class="item-meta">
                    ${b.paymentMode && row.paidAmount > 0 ? `${escapeHtml(b.paymentMode)} &bull; ` : ''}${row.tenantPhone ? escapeHtml(row.tenantPhone) : 'No phone saved'}
                  </div>
                </div>
              </div>
              <div class="item-amount-block">
                <div class="item-amount tabular">${escapeHtml(formatMoney(row.total, c))}</div>
                <div class="item-sub-amount tabular">${amtSub}</div>
              </div>
            </div>
            <div class="bill-breakdown">${parts.join('')}</div>
            <div class="card-actions">
              <button type="button" class="btn btn-sm ${row.balance > 0 ? 'btn-primary' : 'btn-soft'}" data-action="pay-bill" data-bill-id="${escapeHtml(b.id)}">
                ${row.balance > 0 ? 'Record Pay' : 'Paid Info'}
              </button>
              <button type="button" class="btn btn-whatsapp btn-sm" data-action="wa-bill" data-bill-id="${escapeHtml(b.id)}">
                WhatsApp
              </button>
              <button type="button" class="btn btn-soft btn-sm" data-action="pdf-bill" data-bill-id="${escapeHtml(b.id)}">
                PDF
              </button>
              <button type="button" class="btn btn-sm" data-action="edit-bill" data-bill-id="${escapeHtml(b.id)}">
                Edit
              </button>
            </div>
          </article>
        `;
      }

      if (row.isOccupied) {
        return `
          <article class="item-card status-unbilled">
            <div class="item-top">
              <div class="item-identity">
                <div class="room-badge">${escapeHtml(row.roomNumber)}</div>
                <div class="item-title-block">
                  <div class="item-title">
                    <span>${escapeHtml(row.tenantName)}</span>
                    ${statusBadgeHtml('unbilled')}
                  </div>
                  <div class="item-meta">Base rent ${escapeHtml(formatMoney(row.room.baseRent, c))} &bull; Last meter ${row.room.lastMeterReading}</div>
                </div>
              </div>
              <div class="item-amount-block">
                <div class="item-amount tabular">${escapeHtml(formatMoney(row.room.baseRent, c))}</div>
                <div class="item-sub-amount">Base rent</div>
              </div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn btn-primary btn-sm" data-action="create-bill-room" data-room-id="${escapeHtml(row.roomId)}">
                + Create Bill
              </button>
              <button type="button" class="btn btn-sm" data-action="edit-tenant" data-room-id="${escapeHtml(row.roomId)}">
                Renter Info
              </button>
            </div>
          </article>
        `;
      }

      return `
        <article class="item-card status-vacant">
          <div class="item-top">
            <div class="item-identity">
              <div class="room-badge vacant">${escapeHtml(row.roomNumber)}</div>
              <div class="item-title-block">
                <div class="item-title">
                  <span>Vacant Room</span>
                  ${statusBadgeHtml('vacant')}
                </div>
                <div class="item-meta">${escapeHtml(row.room?.type || 'Room')}${row.room?.floor ? ` &bull; ${escapeHtml(row.room.floor)}` : ''}</div>
              </div>
            </div>
            <div class="item-amount-block">
              <div class="item-amount tabular">${escapeHtml(formatMoney(row.room?.baseRent || 0, c))}</div>
              <div class="item-sub-amount">per month</div>
            </div>
          </div>
          <div class="card-actions">
            <button type="button" class="btn btn-soft btn-sm" data-action="edit-tenant" data-room-id="${escapeHtml(row.roomId)}">
              + Add Renter
            </button>
            <button type="button" class="btn btn-sm" data-action="edit-room" data-room-id="${escapeHtml(row.roomId)}">
              Edit Room
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

// ---------- ROOMS VIEW ----------
function renderRooms() {
  const settings = store.getSettings();
  const c = settings.currency || '₹';
  const rooms = store.getRooms();
  const occupied = rooms.filter((r) => r.activeTenant).length;
  $('#rooms-subtitle').textContent = `${rooms.length} total • ${occupied} occupied • ${rooms.length - occupied} vacant`;

  const listEl = $('#rooms-list');
  if (rooms.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        </div>
        <h3>No rooms added yet</h3>
        <p>Create each room with its monthly rent and electricity rate, then add the renter's name and WhatsApp number.</p>
        <div class="action-row">
          <button type="button" class="btn btn-primary" data-action="new-room">+ Add Room</button>
          <button type="button" class="btn btn-soft" data-action="load-sample">Load Demo Rooms</button>
        </div>
      </div>
    `;
    return;
  }

  const q = state.roomsSearch.trim().toLowerCase();
  const filtered = rooms.filter((room) => {
    if (state.roomFilter === 'occupied' && !room.activeTenant) return false;
    if (state.roomFilter === 'vacant' && room.activeTenant) return false;
    if (!q) return true;
    return (
      room.number.toLowerCase().includes(q) ||
      room.type.toLowerCase().includes(q) ||
      (room.activeTenant?.name || '').toLowerCase().includes(q) ||
      (room.activeTenant?.phone || '').toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>No rooms match your filter</h3></div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((room) => {
      const t = room.activeTenant;
      return `
        <article class="item-card ${t ? 'status-paid' : 'status-vacant'}">
          <div class="item-top">
            <div class="item-identity">
              <div class="room-badge ${t ? '' : 'vacant'}">${escapeHtml(room.number)}</div>
              <div class="item-title-block">
                <div class="item-title">
                  <span>${t ? escapeHtml(t.name) : 'Vacant'}</span>
                  ${t ? '<span class="badge badge-paid">Occupied</span>' : '<span class="badge badge-vacant">Vacant</span>'}
                </div>
                <div class="item-meta">
                  ${escapeHtml(room.type)}${room.floor ? ` &bull; ${escapeHtml(room.floor)}` : ''} &bull; Elec ${escapeHtml(c)}${room.elecRate}/u
                </div>
              </div>
            </div>
            <div class="item-amount-block">
              <div class="item-amount tabular">${escapeHtml(formatMoney(room.baseRent, c))}</div>
              <div class="item-sub-amount">Meter: ${room.lastMeterReading}</div>
            </div>
          </div>
          ${
            t
              ? `
                <div class="bill-breakdown">
                  <span>Phone: <strong>${escapeHtml(t.phone || '—')}</strong></span>
                  ${t.fatherName ? `<span>Father: <strong>${escapeHtml(t.fatherName)}${t.fatherPhone ? ` (${escapeHtml(t.fatherPhone)})` : ''}</strong></span>` : t.fatherPhone ? `<span>Father No.: <strong>${escapeHtml(t.fatherPhone)}</strong></span>` : ''}
                  <span>Since: <strong>${escapeHtml(formatDate(t.moveInDate))}</strong></span>
                  <span>Deposit: <strong>${escapeHtml(formatMoney(t.deposit, c))}</strong></span>
                  <span>People: <strong>${t.occupants || 1}</strong></span>
                  ${t.idProofNote ? `<span>ID: <strong>${escapeHtml(t.idProofNote)}</strong></span>` : ''}
                  ${t.aadhaarPdf || t.aadhaarFront || t.aadhaarBack ? `<span class="badge badge-paid">Aadhaar PDF</span>` : ''}
                </div>
                ${t.address ? `<div class="address-line"><strong>Address:</strong> ${escapeHtml(t.address)}</div>` : ''}
              `
              : room.notes
                ? `<div class="bill-breakdown"><span>${escapeHtml(room.notes)}</span></div>`
                : ''
          }
          <div class="card-actions">
            <button type="button" class="btn btn-sm ${t ? 'btn-soft' : 'btn-primary'}" data-action="edit-tenant" data-room-id="${escapeHtml(room.id)}">
              ${t ? 'Edit Renter' : '+ Add Renter'}
            </button>
            ${
              t
                ? `<button type="button" class="btn btn-sm" data-action="view-renter" data-room-id="${escapeHtml(room.id)}" data-history-index="-1">Details</button>
                   <button type="button" class="btn btn-primary btn-sm" data-action="create-bill-room" data-room-id="${escapeHtml(room.id)}">Bill</button>`
                : ''
            }
            <button type="button" class="btn btn-sm" data-action="edit-room" data-room-id="${escapeHtml(room.id)}">Room</button>
            <button type="button" class="btn btn-danger btn-sm" data-action="delete-room" data-room-id="${escapeHtml(room.id)}" aria-label="Delete Room ${escapeHtml(room.number)}">Delete</button>
          </div>
        </article>
      `;
    })
    .join('');
}

// ---------- RENTERS DIRECTORY VIEW ----------
function getInitials(name) {
  const parts = String(name || 'R').trim().split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] || 'R').toUpperCase() + (parts[1]?.[0] || '').toUpperCase();
}

function getPendingTotalForRoom(roomId) {
  return store
    .getBillsForRoom(roomId)
    .reduce((sum, b) => sum + computeBillNumbers(b).balance, 0);
}

function renderRenters() {
  const settings = store.getSettings();
  const c = settings.currency || '₹';
  const cc = settings.countryCode || '91';
  const includePast = state.renterFilter === 'all';
  const allActive = store.getAllRenters(false);
  const allList = store.getAllRenters(includePast);
  const pastCount = store.getAllRenters(true).length - allActive.length;

  $('#renters-subtitle').textContent = `${allActive.length} current${pastCount > 0 ? ` • ${pastCount} past` : ''} • Call, WhatsApp & full details`;

  const listEl = $('#renters-list');
  if (allList.length === 0) {
    listEl.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
        </div>
        <h3>No renters added yet</h3>
        <p>Add a room and assign a renter to see all names, addresses, phone numbers, and WhatsApp contacts here.</p>
        <div class="action-row">
          <button type="button" class="btn btn-primary" data-action="new-room">+ Add Room</button>
          <button type="button" class="btn btn-soft" data-action="load-sample">Load Demo Rooms</button>
        </div>
      </div>
    `;
    return;
  }

  const q = state.rentersSearch.trim().toLowerCase();
  const enriched = allList.map((entry) => ({
    ...entry,
    pendingTotal: entry.isActive ? getPendingTotalForRoom(entry.roomId) : 0,
  }));

  const filtered = enriched.filter((entry) => {
    const t = entry.tenant;
    if (state.renterFilter === 'active' && !entry.isActive) return false;
    if (state.renterFilter === 'aadhaar' && !(t.aadhaarPdf || t.aadhaarFront || t.aadhaarBack)) return false;
    if (state.renterFilter === 'due' && (!entry.isActive || entry.pendingTotal <= 0)) return false;
    if (!q) return true;
    return (
      (t.name || '').toLowerCase().includes(q) ||
      (t.fatherName || '').toLowerCase().includes(q) ||
      (t.fatherPhone || '').toLowerCase().includes(q) ||
      (t.phone || '').toLowerCase().includes(q) ||
      (t.address || '').toLowerCase().includes(q) ||
      (entry.roomNumber || '').toLowerCase().includes(q)
    );
  });

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="empty-state"><h3>No matching renters</h3><p>Try clearing your search or changing the filter.</p></div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((entry) => {
      const t = entry.tenant;
      const phone = (t.phone || '').trim();
      const digits = sanitizePhoneDigits(phone, cc);
      const waHref = digits ? buildWhatsAppUrl(phone, `Hello ${t.name},`, cc) : '';
      const hasAadhaar = Boolean(t.aadhaarPdf || t.aadhaarFront || t.aadhaarBack);

      return `
        <article class="item-card ${entry.isActive ? (entry.pendingTotal > 0 ? 'status-pending' : 'status-paid') : 'status-vacant'}">
          <div class="item-top">
            <div class="item-identity">
              <div class="renter-avatar ${entry.isActive ? '' : 'past'}" aria-hidden="true">${escapeHtml(getInitials(t.name))}</div>
              <div class="item-title-block">
                <div class="item-title">
                  <span>${escapeHtml(t.name)}</span>
                  <span class="badge ${entry.isActive ? 'badge-unbilled' : 'badge-vacant'}">Room ${escapeHtml(entry.roomNumber)}</span>
                  ${!entry.isActive ? '<span class="badge badge-vacant">Moved Out</span>' : ''}
                  ${hasAadhaar ? '<span class="badge badge-paid">Aadhaar</span>' : ''}
                </div>
                <div class="item-meta">
                  ${phone ? `📞 ${escapeHtml(phone)}` : 'No phone saved'}
                  ${entry.isActive && entry.pendingTotal > 0 ? ` &bull; <strong style="color:var(--danger);">Due ${escapeHtml(formatMoney(entry.pendingTotal, c))}</strong>` : ''}
                </div>
              </div>
            </div>
          </div>
          ${
            t.address
              ? `<div class="address-line"><strong>Address:</strong> ${escapeHtml(t.address)}</div>`
              : `<div class="address-line"><em>No address added yet</em></div>`
          }
          <div class="card-actions">
            ${
              phone
                ? `<a class="btn btn-sm btn-soft" data-ext-link="tel" href="tel:${escapeHtml(phone.replace(/\s+/g, ''))}">Call</a>`
                : ''
            }
            ${
              waHref
                ? `<a class="btn btn-whatsapp btn-sm" data-ext-link="wa" href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>`
                : ''
            }
            <button type="button" class="btn btn-primary btn-sm" data-action="view-renter" data-room-id="${escapeHtml(entry.roomId)}" data-history-index="${entry.historyIndex}">
              View Details
            </button>
          </div>
        </article>
      `;
    })
    .join('');
}

async function openRenterProfileDialog(roomId, historyIndex = -1) {
  const room = store.getRoomById(roomId);
  if (!room) return;
  const isActive = historyIndex < 0;
  const t = isActive ? room.activeTenant : room.tenantHistory?.[historyIndex];
  if (!t) return;

  const settings = store.getSettings();
  const c = settings.currency || '₹';
  const cc = settings.countryCode || '91';
  const phone = (t.phone || '').trim();
  const fatherPhone = (t.fatherPhone || '').trim();
  const emergency = (t.emergencyContact || '').trim();
  const waHref = phone ? buildWhatsAppUrl(phone, `Hello ${t.name},`, cc) : '';
  const bills = isActive ? store.getBillsForRoom(room.id) : [];
  const pendingTotal = bills.reduce((sum, b) => sum + computeBillNumbers(b).balance, 0);

  $('#dialog-renter-profile-title').textContent = `${t.name} — Room ${room.number}`;

  const docCardHtml = (key, meta, label) => {
    if (!meta) {
      return `
        <div class="profile-doc-card">
          <div class="doc-slot-title">${label}</div>
          <div class="doc-slot-preview">No PDF uploaded</div>
        </div>
      `;
    }
    const isPdf = meta.mimeType === 'application/pdf';
    return `
      <div class="profile-doc-card">
        <div class="doc-slot-title">${label}</div>
        <div class="doc-slot-preview" id="profile-doc-preview-${key}">
          ${isPdf ? `<span class="doc-pdf-badge">PDF • ${escapeHtml(meta.name || 'aadhaar.pdf')}</span>` : 'Loading…'}
        </div>
        <button type="button" class="btn btn-soft btn-sm" data-profile-doc-view="${key}">View / Download</button>
      </div>
    `;
  };

  const billRowsHtml =
    bills.length === 0
      ? `<div class="hint">No bills recorded for this room yet.</div>`
      : bills
          .slice(0, 12)
          .map((b) => {
            const calc = computeBillNumbers(b);
            return `
              <div class="history-item" style="align-items:center; flex-wrap:wrap;">
                <div>
                  <strong>${escapeHtml(formatMonthLabel(b.month))}</strong>
                  <div class="hint">Total ${escapeHtml(formatMoney(calc.total, c))} • Paid ${escapeHtml(formatMoney(calc.paidAmount, c))}${calc.balance > 0 ? ` • Due ${escapeHtml(formatMoney(calc.balance, c))}` : ''}</div>
                </div>
                <div style="display:flex; gap:0.35rem; align-items:center;">
                  ${statusBadgeHtml(calc.status)}
                  <button type="button" class="btn btn-sm" data-profile-pdf="${escapeHtml(b.id)}">PDF</button>
                </div>
              </div>
            `;
          })
          .join('');

  $('#renter-profile-body').innerHTML = `
    <div class="profile-hero">
      <div class="renter-avatar ${isActive ? '' : 'past'}" aria-hidden="true">${escapeHtml(getInitials(t.name))}</div>
      <div style="min-inline-size:0; flex:1;">
        <div style="font-size:1.1rem; font-weight:800;">${escapeHtml(t.name)}</div>
        <div class="hint">Room ${escapeHtml(room.number)} &bull; ${escapeHtml(room.type)}${room.floor ? ` &bull; ${escapeHtml(room.floor)}` : ''}</div>
        <div style="display:flex; gap:0.35rem; flex-wrap:wrap; margin-top:0.3rem;">
          ${isActive ? '<span class="badge badge-paid">Current Renter</span>' : '<span class="badge badge-vacant">Moved Out</span>'}
          ${isActive && pendingTotal > 0 ? `<span class="badge badge-pending">Pending ${escapeHtml(formatMoney(pendingTotal, c))}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="action-row">
      ${phone ? `<a class="btn btn-soft btn-grow" data-ext-link="tel" href="tel:${escapeHtml(phone.replace(/\s+/g, ''))}">Call ${escapeHtml(phone)}</a>` : ''}
      ${waHref ? `<a class="btn btn-whatsapp btn-grow" data-ext-link="wa" href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">Message on WhatsApp</a>` : ''}
      ${fatherPhone ? `<a class="btn btn-grow" data-ext-link="tel" href="tel:${escapeHtml(fatherPhone.replace(/\s+/g, ''))}">Call Father</a>` : ''}
      ${emergency ? `<a class="btn btn-grow" data-ext-link="tel" href="tel:${escapeHtml(emergency.replace(/\s+/g, ''))}">Emergency Call</a>` : ''}
    </div>

    <div class="profile-detail-list">
      <div class="profile-detail-row"><span class="profile-detail-label">Phone Number</span><span class="profile-detail-val">${escapeHtml(phone || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Father's Name</span><span class="profile-detail-val">${escapeHtml(t.fatherName || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Father's Phone</span><span class="profile-detail-val">${escapeHtml(fatherPhone || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Permanent Address</span><span class="profile-detail-val">${escapeHtml(t.address || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Monthly Rent</span><span class="profile-detail-val tabular">${escapeHtml(formatMoney(room.baseRent, c))}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Security Deposit</span><span class="profile-detail-val tabular">${escapeHtml(formatMoney(t.deposit || 0, c))}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Move-in Date</span><span class="profile-detail-val">${escapeHtml(formatDate(t.moveInDate))}</span></div>
      ${!isActive && t.moveOutDate ? `<div class="profile-detail-row"><span class="profile-detail-label">Move-out Date</span><span class="profile-detail-val">${escapeHtml(formatDate(t.moveOutDate))}</span></div>` : ''}
      <div class="profile-detail-row"><span class="profile-detail-label">No. of People</span><span class="profile-detail-val">${t.occupants || 1}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">ID Proof Note</span><span class="profile-detail-val">${escapeHtml(t.idProofNote || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Emergency Contact</span><span class="profile-detail-val">${escapeHtml(emergency || '—')}</span></div>
    </div>

    <div>
      <div style="font-weight:700; font-size:0.9rem; margin-bottom:0.45rem;">Aadhaar Card (PDF)</div>
      <div style="display:flex; flex-direction:column; gap:0.5rem;">
        ${docCardHtml('pdf', t.aadhaarPdf, 'Aadhaar PDF')}
        ${t.aadhaarFront ? docCardHtml('front', t.aadhaarFront, 'Legacy Aadhaar Front') : ''}
        ${t.aadhaarBack ? docCardHtml('back', t.aadhaarBack, 'Legacy Aadhaar Back') : ''}
      </div>
    </div>

    ${
      isActive
        ? `
          <div>
            <div style="font-weight:700; font-size:0.9rem; margin-bottom:0.45rem;">Billing History</div>
            <div class="history-list">${billRowsHtml}</div>
          </div>
        `
        : ''
    }
  `;

  $('#renter-profile-footer').innerHTML = isActive
    ? `
      <button type="button" class="btn" data-close-dialog="dialog-renter-profile">Close</button>
      <button type="button" class="btn btn-soft" id="btn-profile-edit">Edit Renter</button>
      <button type="button" class="btn btn-primary" id="btn-profile-bill">Create Bill</button>
    `
    : `<button type="button" class="btn btn-primary" data-close-dialog="dialog-renter-profile">Close</button>`;

  state.profileTenant = { roomId, historyIndex, tenant: t };

  // Bind footer actions cleanly
  $('#btn-profile-edit')?.addEventListener('click', () => {
    closeDialog('dialog-renter-profile');
    openTenantDialog(roomId);
  });
  $('#btn-profile-bill')?.addEventListener('click', () => {
    closeDialog('dialog-renter-profile');
    openBillDialog({ roomId });
  });

  openDialog('dialog-renter-profile');

  // Hydrate Aadhaar thumbnails from IndexedDB
  for (const side of ['front', 'back']) {
    const meta = side === 'front' ? t.aadhaarFront : t.aadhaarBack;
    if (meta?.id && meta.mimeType !== 'application/pdf') {
      getDoc(meta.id)
        .then((rec) => {
          const box = $(`#profile-doc-preview-${side}`);
          if (box && rec?.dataUrl) {
            box.innerHTML = `<img src="${rec.dataUrl}" alt="Aadhaar ${side}" class="doc-thumb">`;
          } else if (box) {
            box.textContent = 'File not found';
          }
        })
        .catch(() => {});
    }
  }
}

// ---------- REPORTS VIEW ----------
function renderReports() {
  const settings = store.getSettings();
  const c = settings.currency || '₹';
  const rep = store.getMonthlyReport(state.month);
  const trend = store.getTrendData(state.month, 6);
  const maxTrend = Math.max(1, ...trend.map((t) => Math.max(t.expected, t.collected)));
  const pct = rep.totalExpected > 0 ? Math.round((rep.totalCollected / rep.totalExpected) * 100) : 0;

  $('#print-header').innerHTML = `
    <h1 style="font-size:1.35rem; margin:0;">${escapeHtml(settings.propertyName || 'My Rent Diary')} — Monthly Rent Report</h1>
    <div style="font-size:0.86rem; color:#444; margin-top:0.2rem;">
      Month: <strong>${escapeHtml(formatMonthLabel(state.month))}</strong> &bull;
      Generated: ${escapeHtml(formatDate(getTodayIso()))}
      ${settings.ownerName ? ` &bull; Owner: ${escapeHtml(settings.ownerName)}` : ''}
    </div>
  `;

  const modeEntries = Object.entries(rep.byMode);
  const totalMode = modeEntries.reduce((s, [, v]) => s + v, 0);

  $('#report-content').innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-box">
        <div class="kpi-label">Total Expected</div>
        <div class="kpi-value tabular">${escapeHtml(formatMoney(rep.totalExpected, c))}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Collected (${pct}%)</div>
        <div class="kpi-value ok tabular">${escapeHtml(formatMoney(rep.totalCollected, c))}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Pending Due</div>
        <div class="kpi-value ${rep.totalPending > 0 ? 'danger' : 'ok'} tabular">${escapeHtml(formatMoney(rep.totalPending, c))}</div>
      </div>
      <div class="kpi-box">
        <div class="kpi-label">Electricity</div>
        <div class="kpi-value tabular">${escapeHtml(formatMoney(rep.totalElec, c))}</div>
        <div class="hint tabular">${rep.totalElecUnits} units</div>
      </div>
    </div>

    <div class="card" style="margin-top:0.85rem;">
      <h2 class="section-title">Charge Breakdown</h2>
      <div style="margin-top:0.5rem;">
        <div class="stat-pair"><span>Room Rent</span><strong class="tabular">${escapeHtml(formatMoney(rep.totalRent, c))}</strong></div>
        <div class="stat-pair"><span>Electricity (${rep.totalElecUnits} units)</span><strong class="tabular">${escapeHtml(formatMoney(rep.totalElec, c))}</strong></div>
        <div class="stat-pair"><span>Water / Maintenance</span><strong class="tabular">${escapeHtml(formatMoney(rep.totalWater, c))}</strong></div>
        <div class="stat-pair"><span>Other Charges</span><strong class="tabular">${escapeHtml(formatMoney(rep.totalOther, c))}</strong></div>
        <div class="stat-pair"><span>Previous Pending Carry-Forward</span><strong class="tabular">${escapeHtml(formatMoney(rep.totalPrevDue, c))}</strong></div>
        <div class="stat-pair"><span>Discounts Given</span><strong class="tabular">-${escapeHtml(formatMoney(rep.totalDiscount, c))}</strong></div>
        <hr class="divider">
        <div class="stat-pair" style="font-size:0.96rem;"><strong>Total Billed</strong><strong class="tabular">${escapeHtml(formatMoney(rep.totalExpected, c))}</strong></div>
      </div>
    </div>

    <div class="card" style="margin-top:0.85rem;">
      <h2 class="section-title">Collection by Payment Mode</h2>
      <div class="mode-list">
        ${modeEntries
          .map(([mode, amount]) => {
            const w = totalMode > 0 ? Math.round((amount / totalMode) * 100) : 0;
            return `
              <div class="mode-row">
                <div class="mode-row-top">
                  <span>${escapeHtml(mode)}</span>
                  <strong class="tabular">${escapeHtml(formatMoney(amount, c))} (${w}%)</strong>
                </div>
                <div class="mode-bar-track"><div class="mode-bar-fill" style="width:${w}%"></div></div>
              </div>
            `;
          })
          .join('')}
      </div>
    </div>

    <div class="card" style="margin-top:0.85rem;">
      <h2 class="section-title">Room-by-Room Ledger</h2>
      <div class="hint no-print">Swipe table sideways on small phones to see every column.</div>
      <div class="table-scroll" role="region" aria-label="Monthly room rent ledger table" tabindex="0">
        <table class="report-table">
          <thead>
            <tr>
              <th class="sticky-col">Room</th>
              <th>Renter</th>
              <th class="num">Rent</th>
              <th class="num">Elec</th>
              <th class="num">Water/Oth</th>
              <th class="num">Prev Due</th>
              <th class="num">Total</th>
              <th class="num">Paid</th>
              <th class="num">Balance</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${
              rep.rows.length === 0
                ? '<tr><td colspan="10" style="text-align:center; padding:1.25rem; color:var(--muted);">No rooms recorded for this month yet.</td></tr>'
                : rep.rows
                    .map(
                      (r) => `
                        <tr>
                          <td class="sticky-col"><strong>${escapeHtml(r.roomNumber)}</strong></td>
                          <td>${escapeHtml(r.tenantName)}</td>
                          <td class="num">${r.bill ? escapeHtml(formatMoney(r.baseRent, c)) : '—'}</td>
                          <td class="num">${r.bill ? escapeHtml(formatMoney(r.elecAmount, c)) : '—'}</td>
                          <td class="num">${r.bill ? escapeHtml(formatMoney(r.waterCharge + r.otherCharge, c)) : '—'}</td>
                          <td class="num">${r.bill ? escapeHtml(formatMoney(r.prevDue, c)) : '—'}</td>
                          <td class="num"><strong>${r.bill ? escapeHtml(formatMoney(r.total, c)) : '—'}</strong></td>
                          <td class="num">${r.bill ? escapeHtml(formatMoney(r.paidAmount, c)) : '—'}</td>
                          <td class="num">${r.bill ? escapeHtml(formatMoney(r.balance, c)) : '—'}</td>
                          <td>${statusBadgeHtml(r.status)}</td>
                        </tr>
                      `
                    )
                    .join('')
            }
          </tbody>
          <tfoot>
            <tr>
              <td class="sticky-col">TOTAL</td>
              <td>${rep.counts.billed} billed</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalRent, c))}</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalElec, c))}</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalWater + rep.totalOther, c))}</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalPrevDue, c))}</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalExpected, c))}</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalCollected, c))}</td>
              <td class="num">${escapeHtml(formatMoney(rep.totalPending, c))}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <div class="card no-print" style="margin-top:0.85rem;">
      <h2 class="section-title">6-Month Collection Trend</h2>
      <div class="trend-chart" role="img" aria-label="6-month expected vs collected rent bar chart">
        ${trend
          .map((t) => {
            const eh = t.expected > 0 ? Math.max(4, Math.round((t.expected / maxTrend) * 96)) : 3;
            const ch = t.collected > 0 ? Math.max(4, Math.round((t.collected / maxTrend) * 96)) : 3;
            return `
              <div class="trend-col" title="${escapeHtml(formatMonthLabel(t.month))}: Expected ${escapeHtml(formatMoney(t.expected, c))}, Collected ${escapeHtml(formatMoney(t.collected, c))}">
                <div class="trend-bars">
                  <div class="trend-bar expected" style="height:${eh}px"></div>
                  <div class="trend-bar collected" style="height:${ch}px"></div>
                </div>
                <span class="trend-label">${escapeHtml(formatMonthLabel(t.month, true).split(' ')[0])}</span>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="trend-legend">
        <span><span class="legend-dot" style="background:var(--border)"></span>Expected</span>
        <span><span class="legend-dot" style="background:var(--brand)"></span>Collected</span>
      </div>
    </div>
  `;
}

// ---------- SETTINGS & ABOUT VIEW ----------
function openOwnerDialog() {
  const s = store.getSettings();
  $('#owner-property').value = s.propertyName || '';
  $('#owner-name').value = s.ownerName || '';
  $('#owner-phone').value = s.ownerPhone || '';
  $('#owner-email').value = s.ownerEmail || '';
  $('#owner-address').value = s.propertyAddress || '';
  $('#owner-upi').value = s.upiId || '';
  $('#owner-pay-note').value = s.paymentNote || '';
  openDialog('dialog-owner');
}

function renderSettings() {
  const s = store.getSettings();
  const cc = s.countryCode || '91';
  const ownerDisplay = s.ownerName || 'Add Owner Name';
  const ownerPhone = (s.ownerPhone || '').trim();
  const currentUser = getCurrentUser();
  const ownerWaHref = ownerPhone ? buildWhatsAppUrl(ownerPhone, `Hello from ${s.propertyName || 'RentDiary'}`, cc) : '';

  // 1. Owner & Property Profile card
  $('#owner-profile-card').innerHTML = `
    <div class="owner-hero">
      <div class="owner-avatar" aria-hidden="true">${escapeHtml(getInitials(s.ownerName || s.propertyName || 'R'))}</div>
      <div style="min-inline-size:0; flex:1;">
        <div style="font-size:1.08rem; font-weight:800;">${escapeHtml(s.propertyName || 'My Rent Diary')}</div>
        <div class="hint">${escapeHtml(ownerDisplay)}${ownerPhone ? ` &bull; ${escapeHtml(ownerPhone)}` : ''}</div>
        ${currentUser ? `<div style="margin-top:0.25rem;"><span class="badge badge-paid">Signed in: ${escapeHtml(currentUser.email)}</span></div>` : ''}
        ${
          ownerPhone
            ? `<div style="display:flex; gap:0.4rem; flex-wrap:wrap; margin-top:0.35rem;">
                <a class="btn btn-sm btn-soft" data-ext-link="tel" href="tel:${escapeHtml(ownerPhone.replace(/\s+/g, ''))}">Call</a>
                <a class="btn btn-sm btn-whatsapp" data-ext-link="wa" href="${escapeHtml(ownerWaHref)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
               </div>`
            : ''
        }
      </div>
    </div>
    <div class="profile-detail-list">
      <div class="profile-detail-row"><span class="profile-detail-label">Building / Diary</span><span class="profile-detail-val">${escapeHtml(s.propertyName || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Owner Name</span><span class="profile-detail-val">${escapeHtml(s.ownerName || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Phone Number</span><span class="profile-detail-val">${escapeHtml(ownerPhone || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Email</span><span class="profile-detail-val">${escapeHtml(s.ownerEmail || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Property Address</span><span class="profile-detail-val">${escapeHtml(s.propertyAddress || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">UPI ID</span><span class="profile-detail-val">${escapeHtml(s.upiId || '—')}</span></div>
      <div class="profile-detail-row"><span class="profile-detail-label">Payment Note</span><span class="profile-detail-val">${escapeHtml(s.paymentNote || '—')}</span></div>
    </div>
  `;

  // 2. Quick Renter Contacts list inside Settings
  const renters = store.getAllRenters(false);
  $('#settings-renters-subtitle').textContent = `${renters.length} active renter${renters.length === 1 ? '' : 's'} • Quick call, WhatsApp & address`;
  const rentersBox = $('#settings-renters-list');
  if (renters.length === 0) {
    rentersBox.innerHTML = `<div class="info-box">No active renters yet. Add a room and assign a renter to see quick contacts here.</div>`;
  } else {
    rentersBox.innerHTML = renters
      .map((entry) => {
        const t = entry.tenant;
        const phone = (t.phone || '').trim();
        const waHref = phone ? buildWhatsAppUrl(phone, `Hello ${t.name},`, cc) : '';
        return `
          <div class="quick-renter-row">
            <div class="quick-renter-top">
              <div style="display:flex; align-items:center; gap:0.55rem; min-inline-size:0;">
                <div class="renter-avatar" style="width:36px; height:36px; font-size:0.82rem;" aria-hidden="true">${escapeHtml(getInitials(t.name))}</div>
                <div style="min-inline-size:0;">
                  <div style="font-weight:700; font-size:0.9rem;">${escapeHtml(t.name)} <span class="badge badge-unbilled">Room ${escapeHtml(entry.roomNumber)}</span></div>
                  <div class="hint">${phone ? escapeHtml(phone) : 'No phone saved'}</div>
                </div>
              </div>
              ${t.aadhaarPdf || t.aadhaarFront || t.aadhaarBack ? '<span class="badge badge-paid">Aadhaar</span>' : ''}
            </div>
            <div class="quick-renter-addr"><strong>Address:</strong> ${escapeHtml(t.address || 'Not added yet')}</div>
            <div class="card-actions">
              ${phone ? `<a class="btn btn-sm btn-soft" data-ext-link="tel" href="tel:${escapeHtml(phone.replace(/\s+/g, ''))}">Call</a>` : ''}
              ${waHref ? `<a class="btn btn-whatsapp btn-sm" data-ext-link="wa" href="${escapeHtml(waHref)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : ''}
              <button type="button" class="btn btn-sm" data-action="view-renter" data-room-id="${escapeHtml(entry.roomId)}" data-history-index="-1">Details</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // 3. Offline storage stats
  const stats = store.getStorageStats();
  const kb = (stats.bytes / 1024).toFixed(1);
  $('#storage-stats-box').innerHTML = `
    <strong>Stored locally on this device:</strong><br>
    ${stats.rooms} Rooms &bull; ${stats.tenants} Active Renters &bull; ${stats.bills} Bills &bull; ${kb} KB used<br>
    Last saved: ${escapeHtml(new Date(stats.updatedAt).toLocaleString())}
  `;

  // 4. About summary card
  const docCount = renters.reduce(
    (sum, e) => sum + (e.tenant.aadhaarPdf ? 1 : 0) + (e.tenant.aadhaarFront ? 1 : 0) + (e.tenant.aadhaarBack ? 1 : 0),
    0
  );
  $('#about-app-summary').innerHTML = `
    <div class="settings-stats-grid">
      <div class="settings-stat-box"><strong class="tabular">${stats.rooms}</strong><span>Rooms</span></div>
      <div class="settings-stat-box"><strong class="tabular">${stats.tenants}</strong><span>Renters</span></div>
      <div class="settings-stat-box"><strong class="tabular">${stats.bills}</strong><span>Bills</span></div>
      <div class="settings-stat-box"><strong class="tabular">${docCount}</strong><span>Aadhaar Files</span></div>
    </div>
    <div class="info-box">
      <strong>RentDiary v${escapeHtml(getInstalledVersion())}</strong> &bull; Offline Room Rent Manager<br>
      Manage rooms, renters, Aadhaar copies, monthly rent bills, PDF receipts, WhatsApp messages, and monthly reports privately on your device.
    </div>
  `;

  $('#set-auto-email').checked = s.autoEmailReport !== false;
  refreshEmailReportStatusBox();
  refreshCloudSyncBox();
  $('#set-auto-update').checked = s.autoCheckUpdates !== false;
  refreshUpdateStatusBox();
}

// ---------- ROOM DIALOG ----------
function openRoomDialog(roomId = null) {
  const s = store.getSettings();
  const room = roomId ? store.getRoomById(roomId) : null;
  $('#dialog-room-title').textContent = room ? `Edit Room ${room.number}` : 'Add Room';
  $('#room-id').value = room?.id || '';
  $('#room-number').value = room?.number || '';
  $('#room-floor').value = room?.floor || '';
  $('#room-type').value = room?.type || 'Single Room';
  $('#room-rent').value = room ? room.baseRent : '';
  $('#room-elec-rate').value = room ? room.elecRate : s.defaultElecRate;
  $('#room-water').value = room ? room.waterCharge : s.defaultWaterCharge;
  $('#room-meter').value = room ? room.lastMeterReading : 0;
  $('#room-notes').value = room?.notes || '';
  openDialog('dialog-room');
}

// ---------- TENANT DIALOG & AADHAAR DOCS ----------
function renderDocSlot(side) {
  const slot = $(`#slot-aadhaar-${side}`);
  const preview = $(`#preview-aadhaar-${side}`);
  const viewBtn = slot.querySelector(`[data-doc-view="${side}"]`);
  const removeBtn = slot.querySelector(`[data-doc-remove="${side}"]`);
  const draft = state.tenantDocDraft[side];
  const hasFile = Boolean(draft && !draft.pendingRemove && (draft.meta || draft.dataUrl));

  slot.classList.toggle('has-file', hasFile);
  viewBtn.hidden = !hasFile;
  removeBtn.hidden = !hasFile;

  if (!hasFile) {
    preview.textContent = 'No PDF added';
    return;
  }

  const meta = draft.meta || {};
  const isPdf = meta.mimeType === 'application/pdf';
  if (isPdf) {
    preview.innerHTML = `<span class="doc-pdf-badge">PDF • ${escapeHtml(meta.name || 'aadhaar.pdf')}</span>`;
  } else if (draft.dataUrl) {
    preview.innerHTML = `<img src="${draft.dataUrl}" alt="Aadhaar ${side}" class="doc-thumb">`;
  } else {
    preview.innerHTML = `<span>${escapeHtml(meta.name || 'Saved image')}<br><small>${escapeHtml(formatBytes(meta.size || 0))}</small></span>`;
  }
}

async function hydrateExistingDocPreview(side, docId) {
  if (!docId) return;
  try {
    let rec = await getDoc(docId);
    const current = state.tenantDocDraft[side];
    if (!rec && isCloudSignedIn() && current?.meta && navigator.onLine) {
      rec = await downloadDocFromCloud(current.meta).catch(() => null);
      if (rec) await saveDoc(rec).catch(() => {});
    }
    if (rec && current && current.meta?.id === docId && !current.pendingSave && !current.pendingRemove) {
      current.dataUrl = rec.dataUrl;
      renderDocSlot(side);
    }
  } catch {
    // Ignore read error during preview hydrate
  }
}

function downloadDataUrl(dataUrl, filename, mimeType) {
  const base64 = (dataUrl || '').split(',')[1] || '';
  if (window.AndroidBridge?.saveBinaryFile) {
    window.AndroidBridge.saveBinaryFile(filename, base64, mimeType || 'application/octet-stream');
    return;
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  showToast(`Downloaded ${filename}`);
}

async function openDocViewer(side) {
  const draft = state.tenantDocDraft[side];
  if (!draft || draft.pendingRemove) return;
  let dataUrl = draft.dataUrl;
  const meta = draft.meta || {};
  if (!dataUrl && meta.id) {
    try {
      const rec = await getDoc(meta.id);
      dataUrl = rec?.dataUrl || '';
    } catch {
      showToast('Could not load saved document.');
      return;
    }
  }
  if (!dataUrl) {
    showToast('Document file not found on this device.');
    return;
  }
  state.viewingDoc = {
    dataUrl,
    name: meta.name || `aadhaar-${side}`,
    mimeType: meta.mimeType || 'image/jpeg',
    size: meta.size || 0,
  };
  $('#dialog-doc-view-title').textContent = 'Aadhaar PDF';
  $('#doc-view-meta').textContent = `${state.viewingDoc.name} • ${formatBytes(state.viewingDoc.size)}`;
  const container = $('#doc-view-content');
  if (state.viewingDoc.mimeType === 'application/pdf') {
    if (window.AndroidBridge) {
      container.innerHTML = `<div class="info-box"><strong>PDF saved offline on your phone:</strong><br>${escapeHtml(state.viewingDoc.name)}<br><br>Tap <strong>Download Copy</strong> below to save and open it in any PDF viewer.</div>`;
    } else {
      container.innerHTML = `<iframe class="doc-full-frame" src="${dataUrl}" title="Aadhaar PDF preview"></iframe>`;
    }
  } else {
    container.innerHTML = `<img src="${dataUrl}" alt="Aadhaar ${side} full preview" class="doc-full-img">`;
  }
  openDialog('dialog-doc-view');
}

function openTenantDialog(roomId) {
  const room = store.getRoomById(roomId);
  if (!room) return;
  const c = store.getSettings().currency || '₹';
  const t = room.activeTenant;
  $('#dialog-tenant-title').textContent = t ? `Edit Renter — Room ${room.number}` : `Add Renter — Room ${room.number}`;
  $('#tenant-room-id').value = room.id;
  $('#tenant-room-banner').innerHTML = `
    <strong>Room ${escapeHtml(room.number)}</strong> &bull; ${escapeHtml(room.type)} &bull; Base Rent ${escapeHtml(formatMoney(room.baseRent, c))}
  `;
  $('#tenant-name').value = t?.name || '';
  $('#tenant-father-name').value = t?.fatherName || '';
  $('#tenant-father-phone').value = t?.fatherPhone || '';
  $('#tenant-phone').value = t?.phone || '';
  $('#tenant-address').value = t?.address || '';
  $('#tenant-movein').value = t?.moveInDate || getTodayIso();
  $('#tenant-deposit').value = t?.deposit ?? '';
  $('#tenant-occupants').value = t?.occupants || 1;
  $('#tenant-idproof').value = t?.idProofNote || '';
  $('#tenant-emergency').value = t?.emergencyContact || '';
  $('#btn-move-out-tenant').hidden = !t;

  state.tenantDocDraft = {
    pdf: t?.aadhaarPdf ? { meta: { ...t.aadhaarPdf }, dataUrl: null, oldId: t.aadhaarPdf.id } : null,
  };
  renderDocSlot('pdf');
  if (t?.aadhaarPdf?.id) hydrateExistingDocPreview('pdf', t.aadhaarPdf.id);

  const histWrap = $('#tenant-history-wrap');
  const histList = $('#tenant-history-list');
  if (room.tenantHistory?.length) {
    histWrap.hidden = false;
    histList.innerHTML = room.tenantHistory
      .map(
        (h) => `
          <div class="history-item" style="flex-direction:column; gap:0.2rem;">
            <div style="display:flex; justify-content:space-between; gap:0.5rem;">
              <span><strong>${escapeHtml(h.name)}</strong>${h.phone ? ` (${escapeHtml(h.phone)})` : ''}</span>
              <span class="hint">${escapeHtml(formatDate(h.moveInDate))} → ${escapeHtml(formatDate(h.moveOutDate))}</span>
            </div>
            ${h.address ? `<div class="hint">${escapeHtml(h.address)}</div>` : ''}
          </div>
        `
      )
      .join('');
  } else {
    histWrap.hidden = true;
    histList.innerHTML = '';
  }

  openDialog('dialog-tenant');
}

// ---------- BILL DIALOG ----------
function populateBillRoomSelect(selectedRoomId) {
  const rooms = store.getRooms();
  const sel = $('#bill-room');
  sel.innerHTML = rooms
    .map(
      (r) =>
        `<option value="${escapeHtml(r.id)}" ${r.id === selectedRoomId ? 'selected' : ''}>Room ${escapeHtml(r.number)} — ${escapeHtml(r.activeTenant?.name || 'Vacant')}</option>`
    )
    .join('');
}

function applyRoomDefaultsToBillForm(roomId, monthKey) {
  const room = store.getRoomById(roomId);
  if (!room) return;
  const carry = store.getCarryForwardForRoom(room.id, monthKey);
  $('#bill-tenant-name').value = room.activeTenant?.name || '';
  $('#bill-rent').value = room.baseRent;
  $('#bill-prev-meter').value = carry.prevMeter;
  $('#bill-curr-meter').value = '';
  $('#bill-elec-rate').value = room.elecRate;
  $('#bill-elec-override').value = '';
  $('#bill-water').value = room.waterCharge;
  $('#bill-prev-due').value = carry.prevDue;
  updateBillCalcPreview();
}

function readBillFormData() {
  const roomId = $('#bill-room').value;
  const room = store.getRoomById(roomId);
  const overrideRaw = $('#bill-elec-override').value.trim();
  return {
    id: $('#bill-id').value || null,
    roomId,
    month: $('#bill-month').value || state.month,
    tenantNameSnapshot: $('#bill-tenant-name').value.trim() || room?.activeTenant?.name || 'Tenant',
    tenantPhoneSnapshot: room?.activeTenant?.phone || '',
    baseRent: $('#bill-rent').value,
    prevMeter: $('#bill-prev-meter').value,
    currMeter: $('#bill-curr-meter').value.trim(),
    elecRate: $('#bill-elec-rate').value,
    elecAmountOverride: overrideRaw === '' ? null : num(overrideRaw),
    waterCharge: $('#bill-water').value,
    otherLabel: $('#bill-other-label').value,
    otherCharge: $('#bill-other').value,
    prevDue: $('#bill-prev-due').value,
    discount: $('#bill-discount').value,
    paidAmount: $('#bill-paid').value,
    paymentMode: $('#bill-pay-mode').value,
    paidDate: $('#bill-paid-date').value,
    notes: $('#bill-notes').value,
  };
}

function updateBillCalcPreview() {
  const c = store.getSettings().currency || '₹';
  const raw = readBillFormData();
  const calc = computeBillNumbers(raw);

  const currFilled = raw.currMeter !== '';
  if (currFilled && num(raw.currMeter) < num(raw.prevMeter)) {
    $('#bill-elec-summary').textContent = `Current reading is lower than previous reading — check meter value.`;
  } else {
    $('#bill-elec-summary').textContent = `Units: ${calc.elecUnits} • Electricity: ${formatMoney(calc.elecAmount, c)}`;
  }

  $('#bill-calc-preview').innerHTML = `
    <div class="calc-row"><span>Room Rent</span><span class="tabular">${escapeHtml(formatMoney(calc.baseRent, c))}</span></div>
    ${calc.elecAmount > 0 ? `<div class="calc-row"><span>Electricity (${calc.elecUnits}u)</span><span class="tabular">${escapeHtml(formatMoney(calc.elecAmount, c))}</span></div>` : ''}
    ${calc.waterCharge > 0 ? `<div class="calc-row"><span>Water / Maint.</span><span class="tabular">${escapeHtml(formatMoney(calc.waterCharge, c))}</span></div>` : ''}
    ${calc.otherCharge > 0 ? `<div class="calc-row"><span>${escapeHtml(raw.otherLabel || 'Other')}</span><span class="tabular">${escapeHtml(formatMoney(calc.otherCharge, c))}</span></div>` : ''}
    ${calc.prevDue > 0 ? `<div class="calc-row"><span>Previous Pending Due</span><span class="tabular">${escapeHtml(formatMoney(calc.prevDue, c))}</span></div>` : ''}
    ${calc.discount > 0 ? `<div class="calc-row"><span>Discount</span><span class="tabular">-${escapeHtml(formatMoney(calc.discount, c))}</span></div>` : ''}
    <div class="calc-row total"><span>Total Payable</span><span class="tabular">${escapeHtml(formatMoney(calc.total, c))}</span></div>
    <div class="calc-row balance ${calc.balance === 0 ? 'zero' : ''}">
      <span>${calc.balance === 0 ? 'Status: Paid in Full' : 'Balance Due'}</span>
      <span class="tabular">${escapeHtml(formatMoney(calc.balance, c))}</span>
    </div>
  `;
}

function openBillDialog({ billId = null, roomId = null } = {}) {
  const rooms = store.getRooms();
  if (rooms.length === 0) {
    showToast('Add a room first before creating a bill.');
    switchView('rooms');
    openRoomDialog();
    return;
  }

  const bill = billId ? store.getBillById(billId) : roomId ? store.getBillForRoomMonth(roomId, state.month) : null;
  const targetRoomId = bill?.roomId || roomId || rooms.find((r) => r.activeTenant)?.id || rooms[0].id;
  populateBillRoomSelect(targetRoomId);

  $('#dialog-bill-title').textContent = bill ? `Edit Bill — Room ${bill.roomNumberSnapshot}` : 'Create Rent Bill';
  $('#bill-id').value = bill?.id || '';
  $('#bill-month').value = bill?.month || state.month;
  $('#bill-room').disabled = Boolean(bill);
  $('#btn-delete-bill').hidden = !bill;

  if (bill) {
    $('#bill-tenant-name').value = bill.tenantNameSnapshot || '';
    $('#bill-rent').value = bill.baseRent;
    $('#bill-prev-meter').value = bill.prevMeter ?? 0;
    $('#bill-curr-meter').value = bill.currMeter ?? '';
    $('#bill-elec-rate').value = bill.elecRate ?? store.getSettings().defaultElecRate;
    $('#bill-elec-override').value = bill.elecAmountOverride ?? '';
    $('#bill-water').value = bill.waterCharge ?? 0;
    $('#bill-other-label').value = bill.otherLabel || '';
    $('#bill-other').value = bill.otherCharge ?? 0;
    $('#bill-prev-due').value = bill.prevDue ?? 0;
    $('#bill-discount').value = bill.discount ?? 0;
    $('#bill-paid').value = bill.paidAmount ?? 0;
    $('#bill-pay-mode').value = bill.paymentMode || 'Cash';
    $('#bill-paid-date').value = bill.paidDate || '';
    $('#bill-notes').value = bill.notes || '';
  } else {
    $('#bill-other-label').value = '';
    $('#bill-other').value = 0;
    $('#bill-discount').value = 0;
    $('#bill-paid').value = 0;
    $('#bill-pay-mode').value = 'Cash';
    $('#bill-paid-date').value = '';
    $('#bill-notes').value = '';
    applyRoomDefaultsToBillForm(targetRoomId, state.month);
  }

  updateBillCalcPreview();
  openDialog('dialog-bill');
}

// ---------- PAYMENT DIALOG ----------
function openPaymentDialog(billId) {
  const bill = store.getBillById(billId);
  if (!bill) return;
  const c = store.getSettings().currency || '₹';
  const calc = computeBillNumbers(bill);
  $('#pay-bill-id').value = bill.id;
  $('#pay-bill-info').innerHTML = `
    <strong>Room ${escapeHtml(bill.roomNumberSnapshot)} — ${escapeHtml(bill.tenantNameSnapshot)}</strong><br>
    ${escapeHtml(formatMonthLabel(bill.month))} &bull; Total Bill: <strong>${escapeHtml(formatMoney(calc.total, c))}</strong> &bull;
    Current Balance: <strong>${escapeHtml(formatMoney(calc.balance, c))}</strong>
  `;
  $('#pay-amount').value = calc.paidAmount > 0 ? calc.paidAmount : calc.total;
  $('#pay-mode').value = bill.paymentMode || 'UPI';
  $('#pay-date').value = bill.paidDate || getTodayIso();
  $('#pay-notes').value = bill.notes || '';
  openDialog('dialog-payment');
}

// ---------- WHATSAPP PREVIEW DIALOG ----------
function refreshWaDialog() {
  const settings = store.getSettings();
  const ctx = state.waContext;
  if (!ctx) return;

  const tabs = $('#wa-template-tabs');
  const preview = $('#wa-pdf-preview');
  if (ctx.type === 'report') {
    tabs.hidden = true;
    $('#dialog-wa-title').textContent = 'Monthly Report PDF — WhatsApp';
    const report = store.getMonthlyReport(ctx.reportMonth);
    const msg = buildMonthlyReportMessage({ report, settings });
    $('#wa-phone').value = '';
    $('#wa-message').value = msg;
    preview.innerHTML = renderMonthlyReportPdfHtml({ report, settings });
  } else {
    tabs.hidden = false;
    $('#dialog-wa-title').textContent = 'Rent Bill PDF — WhatsApp';
    const bill = store.getBillById(ctx.billId);
    if (!bill) return;
    const room = store.getRoomById(bill.roomId);
    tabs.querySelectorAll('button').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.waMode === ctx.mode ? 'true' : 'false');
    });
    const phone = room?.activeTenant?.phone || bill.tenantPhoneSnapshot || '';
    $('#wa-phone').value = phone;
    $('#wa-message').value = buildBillMessage({ bill, room, settings, mode: ctx.mode });
    preview.innerHTML = renderBillInvoiceHtml({ bill, room, settings });
  }

  updateWaSendHref();
  $('#btn-wa-native-share').hidden = !(window.AndroidBridge?.shareText || navigator.share);
  $('#btn-wa-send-pdf').hidden = false;
  $('#btn-wa-download-pdf').hidden = false;
  $('#btn-wa-send').className = 'btn';
  $('#btn-wa-send').textContent = 'Send Text';
}

function updateWaSendHref() {
  const settings = store.getSettings();
  const phone = $('#wa-phone').value.trim();
  const msg = $('#wa-message').value;
  $('#btn-wa-send').href = buildWhatsAppUrl(phone, msg, settings.countryCode || '91');
}

function openWhatsAppForBill(billId, mode = null) {
  const bill = store.getBillById(billId);
  if (!bill) return;
  const calc = computeBillNumbers(bill);
  const autoMode = mode || (calc.balance === 0 ? 'receipt' : 'bill');
  state.waContext = { type: 'bill', billId, mode: autoMode };
  refreshWaDialog();
  openDialog('dialog-whatsapp');
}

function openWhatsAppForReport(monthKey) {
  state.waContext = { type: 'report', reportMonth: monthKey };
  refreshWaDialog();
  openDialog('dialog-whatsapp');
}

// ---------- BILL PDF PREVIEW DIALOG ----------
function openBillPdfDialog(billId) {
  const bill = store.getBillById(billId);
  if (!bill) return;
  const room = store.getRoomById(bill.roomId);
  const settings = store.getSettings();
  state.pdfBillId = billId;
  const html = renderBillInvoiceHtml({ bill, room, settings });
  $('#dialog-bill-pdf-title').textContent = `Room ${bill.roomNumberSnapshot} — ${formatMonthLabel(bill.month)} PDF`;
  $('#bill-pdf-preview').innerHTML = html;
  $('#bill-pdf-sheet').innerHTML = html;
  openDialog('dialog-bill-pdf');
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function downloadBillPdf(billId) {
  const bill = store.getBillById(billId);
  if (!bill) return;
  const room = store.getRoomById(bill.roomId);
  const settings = store.getSettings();
  if (window.AndroidBridge?.saveBillPdf) {
    const payload = buildBillPdfPayload(bill, room, settings);
    window.AndroidBridge.saveBillPdf(JSON.stringify(payload));
    return;
  }
  const { filename, blob } = generateBillPdfBlob(bill, room, settings);
  downloadBlob(blob, filename);
  showToast(`Downloaded ${filename}`);
}

async function sendBillPdfOnWhatsApp(billId, modeOverride = null, phoneOverride = null, captionOverride = null) {
  const bill = store.getBillById(billId);
  if (!bill) return;
  const room = store.getRoomById(bill.roomId);
  const settings = store.getSettings();
  const calc = computeBillNumbers(bill);
  const mode = modeOverride || (calc.balance === 0 ? 'receipt' : 'bill');
  const caption = captionOverride ?? buildBillMessage({ bill, room, settings, mode });
  const rawPhone = phoneOverride ?? (room?.activeTenant?.phone || bill.tenantPhoneSnapshot || '');
  const digits = sanitizePhoneDigits(rawPhone, settings.countryCode || '91');

  // 1. Native Android APK: real vector PDF attached directly into WhatsApp!
  if (window.AndroidBridge?.shareBillPdf) {
    const payload = buildBillPdfPayload(bill, room, settings);
    window.AndroidBridge.shareBillPdf(JSON.stringify(payload), digits, caption);
    return;
  }

  // 2. Browser / PWA: generate real offline .pdf File
  const { filename, blob } = generateBillPdfBlob(bill, room, settings);
  const pdfFile = new File([blob], filename, { type: 'application/pdf' });

  // Mobile Chrome / Safari Share Sheet with PDF attached!
  if (navigator.canShare?.({ files: [pdfFile] })) {
    try {
      await navigator.share({
        files: [pdfFile],
        title: filename,
        text: caption,
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  // 3. Desktop browser fallback: download PDF & open WhatsApp chat
  downloadBlob(blob, filename);
  showToast(`PDF saved (${filename}). Attach it in WhatsApp!`);
  const url = buildWhatsAppUrl(rawPhone, caption, settings.countryCode || '91');
  window.open(url, '_blank', 'noopener,noreferrer');
}

function downloadReportPdf(monthKey) {
  const report = store.getMonthlyReport(monthKey);
  const settings = store.getSettings();
  if (window.AndroidBridge?.saveBillPdf) {
    const payload = buildMonthlyReportPdfPayload(report, settings);
    window.AndroidBridge.saveBillPdf(JSON.stringify(payload));
    return;
  }
  const { filename, blob } = generateMonthlyReportPdfBlob(report, settings);
  downloadBlob(blob, filename);
  showToast(`Downloaded ${filename}`);
}

async function sendReportPdfOnWhatsApp(monthKey, phoneOverride = '', captionOverride = null) {
  const report = store.getMonthlyReport(monthKey);
  const settings = store.getSettings();
  const caption = captionOverride ?? buildMonthlyReportMessage({ report, settings });
  const rawPhone = phoneOverride || '';
  const digits = sanitizePhoneDigits(rawPhone, settings.countryCode || '91');

  if (window.AndroidBridge?.shareBillPdf) {
    const payload = buildMonthlyReportPdfPayload(report, settings);
    window.AndroidBridge.shareBillPdf(JSON.stringify(payload), digits, caption);
    return;
  }

  const { filename, blob } = generateMonthlyReportPdfBlob(report, settings);
  const pdfFile = new File([blob], filename, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [pdfFile] })) {
    try {
      await navigator.share({ files: [pdfFile], title: filename, text: caption });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  downloadBlob(blob, filename);
  showToast(`PDF saved (${filename}). Attach it in WhatsApp!`);
  const url = buildWhatsAppUrl(rawPhone, caption, settings.countryCode || '91');
  window.open(url, '_blank', 'noopener,noreferrer');
}

function printBillPdf() {
  if (!state.pdfBillId) return;
  document.body.classList.add('printing-bill');
  if (window.AndroidBridge?.printPage) {
    window.AndroidBridge.printPage();
  } else {
    const cleanup = () => document.body.classList.remove('printing-bill');
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  }
}

// ---------- EVENTS ----------
function bindEvents() {
  // Bottom nav
  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.nav));
  });

  // Header quick add
  $('#header-quick-add').addEventListener('click', () => {
    if (state.view === 'rooms') openRoomDialog();
    else openBillDialog();
  });

  // Month switchers
  document.querySelectorAll('[data-month-shift]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.month = shiftMonthKey(state.month, Number(btn.dataset.monthShift));
      renderCurrentView();
    });
  });
  document.querySelectorAll('[data-month-today]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.month = getCurrentMonthKey();
      renderCurrentView();
    });
  });

  // Close dialog buttons
  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    btn.addEventListener('click', () => closeDialog(btn.dataset.closeDialog));
  });

  // Diary actions
  $('#btn-create-bill').addEventListener('click', () => openBillDialog());
  $('#btn-autofill-month').addEventListener('click', () => {
    const count = store.generateBillsForMonth(state.month);
    if (count > 0) {
      showToast(`Created ${count} draft bill${count > 1 ? 's' : ''}. Tap Edit to add meter readings.`);
      renderCurrentView();
    } else {
      showToast('All occupied rooms already have bills for this month.');
    }
  });
  $('#diary-search').addEventListener('input', (e) => {
    state.diarySearch = e.target.value;
    renderDiary();
  });
  $('#diary-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    state.diaryFilter = btn.dataset.filter;
    $('#diary-filters')
      .querySelectorAll('.chip')
      .forEach((c) => c.setAttribute('aria-pressed', c === btn ? 'true' : 'false'));
    renderDiary();
  });

  // Rooms actions
  $('#btn-add-room').addEventListener('click', () => openRoomDialog());
  $('#rooms-search').addEventListener('input', (e) => {
    state.roomsSearch = e.target.value;
    renderRooms();
  });
  $('#rooms-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-room-filter]');
    if (!btn) return;
    state.roomFilter = btn.dataset.roomFilter;
    $('#rooms-filters')
      .querySelectorAll('.chip')
      .forEach((c) => c.setAttribute('aria-pressed', c === btn ? 'true' : 'false'));
    renderRooms();
  });

  // Renters directory actions
  $('#renters-search').addEventListener('input', (e) => {
    state.rentersSearch = e.target.value;
    renderRenters();
  });
  $('#renters-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-renter-filter]');
    if (!btn) return;
    state.renterFilter = btn.dataset.renterFilter;
    $('#renters-filters')
      .querySelectorAll('.chip')
      .forEach((c) => c.setAttribute('aria-pressed', c === btn ? 'true' : 'false'));
    renderRenters();
  });

  // External tel: / WhatsApp links inside Android APK WebView
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-ext-link]');
    if (!link) return;
    if (window.AndroidBridge?.openExternal) {
      e.preventDefault();
      window.AndroidBridge.openExternal(link.href);
    }
  });

  // Full renter profile modal actions (view Aadhaar / open bill PDF)
  $('#dialog-renter-profile').addEventListener('click', async (e) => {
    const pdfBtn = e.target.closest('[data-profile-pdf]');
    if (pdfBtn) {
      closeDialog('dialog-renter-profile');
      openBillPdfDialog(pdfBtn.dataset.profilePdf);
      return;
    }
    const docBtn = e.target.closest('[data-profile-doc-view]');
    if (docBtn && state.profileTenant?.tenant) {
      const side = docBtn.dataset.profileDocView;
      const meta =
        side === 'pdf'
          ? state.profileTenant.tenant.aadhaarPdf
          : side === 'front'
            ? state.profileTenant.tenant.aadhaarFront
            : state.profileTenant.tenant.aadhaarBack;
      if (!meta?.id) return;
      try {
        let rec = await getDoc(meta.id);
        if (!rec && isCloudSignedIn() && navigator.onLine) {
          rec = await downloadDocFromCloud(meta).catch(() => null);
          if (rec) await saveDoc(rec).catch(() => {});
        }
        if (!rec?.dataUrl) {
          showToast('Document file not found on this device.');
          return;
        }
        state.viewingDoc = {
          dataUrl: rec.dataUrl,
          name: meta.name || `aadhaar.pdf`,
          mimeType: meta.mimeType || 'application/pdf',
          size: meta.size || 0,
        };
        $('#dialog-doc-view-title').textContent = `${state.profileTenant.tenant.name} — Aadhaar ${side === 'pdf' ? 'PDF' : side === 'front' ? 'Front' : 'Back'}`;
        $('#doc-view-meta').textContent = `${state.viewingDoc.name} • ${formatBytes(state.viewingDoc.size)}`;
        const container = $('#doc-view-content');
        if (state.viewingDoc.mimeType === 'application/pdf') {
          container.innerHTML = window.AndroidBridge
            ? `<div class="info-box"><strong>PDF saved offline on your phone:</strong><br>${escapeHtml(state.viewingDoc.name)}<br><br>Tap <strong>Download Copy</strong> below to open it.</div>`
            : `<iframe class="doc-full-frame" src="${rec.dataUrl}" title="Aadhaar PDF preview"></iframe>`;
        } else {
          container.innerHTML = `<img src="${rec.dataUrl}" alt="Aadhaar ${side}" class="doc-full-img">`;
        }
        openDialog('dialog-doc-view');
      } catch {
        showToast('Could not open document.');
      }
    }
  });

  // Delegated card actions in main
  document.querySelector('main').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'new-room') openRoomDialog();
    else if (action === 'load-sample') {
      store.loadSampleData(state.month);
      showToast('Demo rooms loaded! Try editing bills or WhatsApp preview.');
      renderCurrentView();
    } else if (action === 'edit-room') openRoomDialog(btn.dataset.roomId);
    else if (action === 'edit-tenant') openTenantDialog(btn.dataset.roomId);
    else if (action === 'view-renter') {
      openRenterProfileDialog(btn.dataset.roomId, Number(btn.dataset.historyIndex ?? -1));
    }
    else if (action === 'create-bill-room') openBillDialog({ roomId: btn.dataset.roomId });
    else if (action === 'edit-bill') openBillDialog({ billId: btn.dataset.billId });
    else if (action === 'pay-bill') openPaymentDialog(btn.dataset.billId);
    else if (action === 'wa-bill') openWhatsAppForBill(btn.dataset.billId);
    else if (action === 'pdf-bill') openBillPdfDialog(btn.dataset.billId);
    else if (action === 'delete-room') {
      const room = store.getRoomById(btn.dataset.roomId);
      if (!room) return;
      const ok = await confirmAction({
        title: `Delete Room ${room.number}?`,
        message: `This will remove Room ${room.number}, its renter details, and all its bills from this phone.`,
        okLabel: 'Delete Room',
      });
      if (ok) {
        if (room.activeTenant?.aadhaarPdf?.id) deleteDoc(room.activeTenant.aadhaarPdf.id).catch(() => {});
        if (room.activeTenant?.aadhaarFront?.id) deleteDoc(room.activeTenant.aadhaarFront.id).catch(() => {});
        if (room.activeTenant?.aadhaarBack?.id) deleteDoc(room.activeTenant.aadhaarBack.id).catch(() => {});
        for (const h of room.tenantHistory || []) {
          if (h.aadhaarPdf?.id) deleteDoc(h.aadhaarPdf.id).catch(() => {});
          if (h.aadhaarFront?.id) deleteDoc(h.aadhaarFront.id).catch(() => {});
          if (h.aadhaarBack?.id) deleteDoc(h.aadhaarBack.id).catch(() => {});
        }
        store.deleteRoom(room.id);
        showToast(`Room ${room.number} deleted.`);
        renderCurrentView();
      }
    }
  });

  // Report actions
  $('#btn-report-wa').addEventListener('click', () => openWhatsAppForReport(state.month));
  $('#btn-report-email').addEventListener('click', () => sendMonthlyReportEmail(state.month));
  $('#btn-report-csv').addEventListener('click', () => {
    const csv = store.buildMonthlyCsv(state.month);
    triggerDownload(`rentdiary-report-${state.month}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('Monthly CSV downloaded!');
  });
  $('#btn-report-print').addEventListener('click', () => {
    if (window.AndroidBridge?.printPage) window.AndroidBridge.printPage();
    else window.print();
  });

  // Room form submit
  $('#form-room').addEventListener('submit', (e) => {
    e.preventDefault();
    const id = $('#room-id').value || null;
    const saved = store.upsertRoom({
      id,
      number: $('#room-number').value,
      floor: $('#room-floor').value,
      type: $('#room-type').value,
      baseRent: $('#room-rent').value,
      elecRate: $('#room-elec-rate').value,
      waterCharge: $('#room-water').value,
      lastMeterReading: $('#room-meter').value,
      notes: $('#room-notes').value,
    });
    closeDialog('dialog-room');
    showToast(id ? `Room ${saved.number} updated.` : `Room ${saved.number} added!`);
    renderCurrentView();
  });

  // Aadhaar single PDF upload/view/remove controls inside tenant dialog
  $('#input-aadhaar-pdf').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const prepared = await preparePdfOnlyFile(file);
      const oldId = state.tenantDocDraft.pdf?.oldId || state.tenantDocDraft.pdf?.meta?.id || null;
      const newId = `doc_${Date.now().toString(36)}_pdf_${Math.random().toString(36).slice(2, 6)}`;
      state.tenantDocDraft.pdf = {
        meta: {
          id: newId,
          name: prepared.name,
          mimeType: 'application/pdf',
          size: prepared.size,
          updatedAt: new Date().toISOString(),
        },
        dataUrl: prepared.dataUrl,
        pendingSave: true,
        pendingRemove: false,
        oldId,
      };
      renderDocSlot('pdf');
      showToast(`Aadhaar PDF ready (${formatBytes(prepared.size)}). Tap Save Renter!`);
    } catch (err) {
      showToast(err.message || 'Please upload a PDF file only (.pdf).');
    }
  });

  $('#dialog-tenant').addEventListener('click', (e) => {
    const uploadBtn = e.target.closest('[data-doc-upload]');
    if (uploadBtn) {
      $(`#input-aadhaar-${uploadBtn.dataset.docUpload}`).click();
      return;
    }
    const viewBtn = e.target.closest('[data-doc-view]');
    if (viewBtn) {
      openDocViewer(viewBtn.dataset.docView);
      return;
    }
    const removeBtn = e.target.closest('[data-doc-remove]');
    if (removeBtn) {
      const side = removeBtn.dataset.docRemove;
      const cur = state.tenantDocDraft[side];
      const oldId = cur?.oldId || (!cur?.pendingSave ? cur?.meta?.id : null);
      state.tenantDocDraft[side] = oldId ? { meta: null, dataUrl: null, pendingRemove: true, oldId } : null;
      renderDocSlot(side);
    }
  });

  $('#btn-doc-view-download').addEventListener('click', () => {
    if (!state.viewingDoc) return;
    downloadDataUrl(state.viewingDoc.dataUrl, state.viewingDoc.name, state.viewingDoc.mimeType);
  });

  // Tenant form submit & move out
  $('#form-tenant').addEventListener('submit', async (e) => {
    e.preventDefault();
    const roomId = $('#tenant-room-id').value;
    const finalDocs = {};
    try {
      const draft = state.tenantDocDraft.pdf;
      if (!draft) {
        finalDocs.pdf = null;
      } else if (draft.pendingRemove) {
        if (draft.oldId) {
          await deleteDoc(draft.oldId).catch(() => {});
          deleteDocFromCloud(draft.oldId).catch(() => {});
        }
        finalDocs.pdf = null;
      } else if (draft.pendingSave) {
        const docRecord = {
          id: draft.meta.id,
          name: draft.meta.name,
          mimeType: 'application/pdf',
          size: draft.meta.size,
          dataUrl: draft.dataUrl,
          updatedAt: draft.meta.updatedAt,
        };
        await saveDoc(docRecord);
        if (isCloudSignedIn() && navigator.onLine) {
          uploadDocToCloud(docRecord).catch(() => {});
        }
        if (draft.oldId && draft.oldId !== draft.meta.id) {
          await deleteDoc(draft.oldId).catch(() => {});
          deleteDocFromCloud(draft.oldId).catch(() => {});
        }
        finalDocs.pdf = draft.meta;
      } else {
        finalDocs.pdf = draft.meta;
      }
    } catch (err) {
      showToast(err.message || 'Could not save Aadhaar PDF on phone.');
      return;
    }

    store.saveTenant(roomId, {
      name: $('#tenant-name').value,
      fatherName: $('#tenant-father-name').value,
      fatherPhone: $('#tenant-father-phone').value,
      phone: $('#tenant-phone').value,
      address: $('#tenant-address').value,
      moveInDate: $('#tenant-movein').value,
      deposit: $('#tenant-deposit').value,
      occupants: $('#tenant-occupants').value,
      idProofNote: $('#tenant-idproof').value,
      emergencyContact: $('#tenant-emergency').value,
      aadhaarPdf: finalDocs.pdf,
    });
    closeDialog('dialog-tenant');
    showToast('Renter details & documents saved on phone.');
    renderCurrentView();
  });

  $('#btn-move-out-tenant').addEventListener('click', async () => {
    const roomId = $('#tenant-room-id').value;
    const room = store.getRoomById(roomId);
    if (!room?.activeTenant) return;
    const ok = await confirmAction({
      title: `Move out ${room.activeTenant.name}?`,
      message: `Room ${room.number} will become Vacant. Their stay record will be kept in room history.`,
      okLabel: 'Move Out',
    });
    if (ok) {
      store.moveOutTenant(roomId, getTodayIso());
      closeDialog('dialog-tenant');
      showToast(`Room ${room.number} is now vacant.`);
      renderCurrentView();
    }
  });

  // Bill form live calculation & submit
  $('#bill-room').addEventListener('change', (e) => {
    applyRoomDefaultsToBillForm(e.target.value, $('#bill-month').value || state.month);
  });
  $('#bill-month').addEventListener('change', (e) => {
    if (!$('#bill-id').value) {
      applyRoomDefaultsToBillForm($('#bill-room').value, e.target.value || state.month);
    }
  });
  $('#form-bill').addEventListener('input', () => updateBillCalcPreview());

  const saveBillFromForm = (after = 'none') => {
    const form = $('#form-bill');
    if (!form.reportValidity()) return;
    const data = readBillFormData();
    const existing = data.id ? store.getBillById(data.id) : store.getBillForRoomMonth(data.roomId, data.month);
    const saved = store.upsertBill({ ...data, id: existing?.id || null });
    if (saved.month !== state.month) state.month = saved.month;
    closeDialog('dialog-bill');
    showToast(`Bill saved for Room ${saved.roomNumberSnapshot}.`);
    renderCurrentView();
    if (after === 'wa') openWhatsAppForBill(saved.id);
    else if (after === 'pdf') openBillPdfDialog(saved.id);
  };

  $('#form-bill').addEventListener('submit', (e) => {
    e.preventDefault();
    saveBillFromForm('none');
  });
  $('#btn-save-and-wa').addEventListener('click', () => saveBillFromForm('wa'));
  $('#btn-save-and-pdf').addEventListener('click', () => saveBillFromForm('pdf'));

  // Bill PDF dialog buttons
  $('#btn-pdf-print').addEventListener('click', () => printBillPdf());
  $('#btn-pdf-download').addEventListener('click', () => {
    if (state.pdfBillId) downloadBillPdf(state.pdfBillId);
  });
  $('#btn-pdf-send-wa').addEventListener('click', () => {
    if (state.pdfBillId) sendBillPdfOnWhatsApp(state.pdfBillId);
  });
  $('#dialog-bill-pdf').addEventListener('close', () => {
    document.body.classList.remove('printing-bill');
  });
  $('#btn-delete-bill').addEventListener('click', async () => {
    const billId = $('#bill-id').value;
    const bill = store.getBillById(billId);
    if (!bill) return;
    const ok = await confirmAction({
      title: `Delete Bill for Room ${bill.roomNumberSnapshot}?`,
      message: `Remove the ${formatMonthLabel(bill.month)} bill permanently from this phone?`,
      okLabel: 'Delete Bill',
    });
    if (ok) {
      store.deleteBill(billId);
      closeDialog('dialog-bill');
      showToast('Bill deleted.');
      renderCurrentView();
    }
  });

  // Payment dialog
  $('#btn-pay-full').addEventListener('click', () => {
    const bill = store.getBillById($('#pay-bill-id').value);
    if (!bill) return;
    $('#pay-amount').value = computeBillNumbers(bill).total;
    if (!$('#pay-date').value) $('#pay-date').value = getTodayIso();
  });
  $('#btn-pay-zero').addEventListener('click', () => {
    $('#pay-amount').value = 0;
  });

  const savePaymentFromForm = (after = 'none') => {
    const form = $('#form-payment');
    if (!form.reportValidity()) return;
    const billId = $('#pay-bill-id').value;
    store.recordPayment(billId, {
      amount: $('#pay-amount').value,
      mode: $('#pay-mode').value,
      date: $('#pay-date').value || getTodayIso(),
      notes: $('#pay-notes').value,
    });
    closeDialog('dialog-payment');
    showToast('Payment saved!');
    renderCurrentView();
    if (after === 'wa') openWhatsAppForBill(billId, 'receipt');
    else if (after === 'pdf') openBillPdfDialog(billId);
  };

  $('#form-payment').addEventListener('submit', (e) => {
    e.preventDefault();
    savePaymentFromForm('none');
  });
  $('#btn-pay-save-wa').addEventListener('click', () => savePaymentFromForm('wa'));
  $('#btn-pay-save-pdf').addEventListener('click', () => savePaymentFromForm('pdf'));

  // WhatsApp preview dialog
  $('#wa-template-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-wa-mode]');
    if (!btn || !state.waContext) return;
    state.waContext.mode = btn.dataset.waMode;
    refreshWaDialog();
  });
  $('#wa-phone').addEventListener('input', updateWaSendHref);
  $('#wa-message').addEventListener('input', updateWaSendHref);

  $('#btn-wa-download-pdf').addEventListener('click', () => {
    const ctx = state.waContext;
    if (!ctx) return;
    if (ctx.type === 'report') downloadReportPdf(ctx.reportMonth);
    else downloadBillPdf(ctx.billId);
  });

  $('#btn-wa-send-pdf').addEventListener('click', () => {
    const ctx = state.waContext;
    if (!ctx) return;
    const phone = $('#wa-phone').value.trim();
    const caption = $('#wa-message').value;
    if (ctx.type === 'report') sendReportPdfOnWhatsApp(ctx.reportMonth, phone, caption);
    else sendBillPdfOnWhatsApp(ctx.billId, ctx.mode, phone, caption);
  });

  $('#btn-wa-send').addEventListener('click', (e) => {
    if (window.AndroidBridge?.openExternal) {
      e.preventDefault();
      window.AndroidBridge.openExternal($('#btn-wa-send').href);
    }
  });

  $('#btn-wa-copy').addEventListener('click', async () => {
    const text = $('#wa-message').value;
    if (window.AndroidBridge?.copyText) {
      window.AndroidBridge.copyText(text);
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      showToast('Message copied! Paste in WhatsApp.');
    } catch {
      const ta = $('#wa-message');
      ta.select();
      document.execCommand('copy');
      showToast('Message copied!');
    }
  });

  $('#btn-wa-native-share').addEventListener('click', async () => {
    const text = $('#wa-message').value;
    if (window.AndroidBridge?.shareText) {
      window.AndroidBridge.shareText(text);
      return;
    }
    try {
      await navigator.share({ text });
    } catch {
      // User cancelled share sheet
    }
  });

  // Owner profile dialog & quick renters button
  $('#btn-edit-owner').addEventListener('click', () => openOwnerDialog());
  $('#btn-logout').addEventListener('click', async () => {
    const ok = await confirmAction({
      title: 'Log out of RentDiary?',
      message: 'Your saved rooms, renters, bills, and Aadhaar files will remain safely on this device and in your online cloud account.',
      okLabel: 'Log Out',
      danger: false,
    });
    if (!ok) return;
    await cloudSignOut().catch(() => {});
    logoutAccount();
    store.clearActiveSessionState();
    applyTheme(store.getSettings().theme);
    renderCurrentView();
    showAuthScreen('login');
    showToast('Logged out successfully.');
  });

  // Supabase Cloud Sync actions
  $('#btn-cloud-sync-now').addEventListener('click', () => syncWithCloud({ manual: true }));
  $('#btn-cloud-pull').addEventListener('click', async () => {
    if (!isCloudSignedIn()) {
      showAuthScreen('login');
      showToast('Sign in with your Gmail cloud account first.');
      return;
    }
    const ok = await confirmAction({
      title: 'Restore data from Supabase Cloud?',
      message: 'This will replace local data on this phone with your latest online backup (including Aadhaar files).',
      okLabel: 'Restore',
      danger: false,
    });
    if (!ok) return;
    await pullFromCloudAndApply(true);
  });
  $('#btn-cloud-connect').addEventListener('click', () => {
    showAuthScreen('login');
  });
  $('#btn-settings-open-renters').addEventListener('click', () => switchView('renters'));
  $('#form-owner').addEventListener('submit', (e) => {
    e.preventDefault();
    store.updateSettings({
      propertyName: $('#owner-property').value.trim(),
      ownerName: $('#owner-name').value.trim(),
      ownerPhone: $('#owner-phone').value.trim(),
      ownerEmail: $('#owner-email').value.trim(),
      propertyAddress: $('#owner-address').value.trim(),
      upiId: $('#owner-upi').value.trim(),
      paymentNote: $('#owner-pay-note').value.trim(),
    });
    closeDialog('dialog-owner');
    updateHeader();
    renderSettings();
    showToast('Owner details saved!');
  });

  // Backup export / import / sample / clear
  $('#btn-export-backup').addEventListener('click', async () => {
    let docs = [];
    try {
      docs = await getAllDocs();
    } catch {
      docs = [];
    }
    const baseObj = JSON.parse(store.exportBackupJson());
    baseObj.documents = docs;
    const json = JSON.stringify(baseObj, null, 2);
    triggerDownload(`rentdiary-backup-${getTodayIso()}.json`, json, 'application/json');
    showToast(docs.length ? `Backup saved (with ${docs.length} Aadhaar file${docs.length > 1 ? 's' : ''})!` : 'Backup file saved to downloads!');
  });
  $('#btn-import-backup').addEventListener('click', () => {
    $('#import-file-input').click();
  });
  $('#import-file-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const ok = await confirmAction({
        title: 'Restore this backup?',
        message: 'Your current phone data will be replaced with the data from this backup file.',
        okLabel: 'Restore',
        danger: false,
      });
      if (!ok) return;
      const stats = store.importBackupJson(text);
      if (Array.isArray(parsed?.documents) && parsed.documents.length > 0) {
        try {
          await clearAllDocs();
          for (const d of parsed.documents) {
            if (d?.id && d?.dataUrl) await saveDoc(d);
          }
        } catch {
          showToast('Restored rooms, but some Aadhaar files could not be saved.');
        }
      }
      applyTheme(store.getSettings().theme);
      showToast(`Restored ${stats.rooms} rooms & ${stats.bills} bills!`);
      renderCurrentView();
    } catch (err) {
      showToast(err.message || 'Could not restore backup.');
    }
  });
  $('#btn-clear-all').addEventListener('click', async () => {
    const ok = await confirmAction({
      title: 'Clear ALL diary data?',
      message: 'This permanently deletes all rooms, renters, and bills stored on this phone. Export a backup first if you need it.',
      okLabel: 'Clear Everything',
    });
    if (ok) {
      store.clearAll();
      await clearAllDocs().catch(() => {});
      showToast('All data cleared.');
      renderCurrentView();
    }
  });

  // Online / Offline status
  window.addEventListener('online', updateHeader);
  window.addEventListener('offline', updateHeader);

  // PWA install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
    if (sessionStorage.getItem('hideInstallBanner') !== '1') {
      $('#install-banner').hidden = false;
    }
  });
  $('#btn-install-app').addEventListener('click', async () => {
    if (!state.deferredInstallPrompt) return;
    state.deferredInstallPrompt.prompt();
    const res = await state.deferredInstallPrompt.userChoice;
    state.deferredInstallPrompt = null;
    $('#install-banner').hidden = true;
    if (res.outcome === 'accepted') showToast('RentDiary installed!');
  });
  $('#btn-dismiss-install').addEventListener('click', () => {
    sessionStorage.setItem('hideInstallBanner', '1');
    $('#install-banner').hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    $('#install-banner').hidden = true;
    showToast('RentDiary added to your home screen!');
  });

  // Monthly email report events
  $('#set-auto-email').addEventListener('change', (e) => {
    store.updateSettings({ autoEmailReport: e.target.checked });
    showToast(e.target.checked ? 'Monthly email reminder enabled.' : 'Monthly email reminder paused.');
  });
  $('#btn-send-prev-month-email').addEventListener('click', () => {
    const prev = shiftMonthKey(getCurrentMonthKey(), -1);
    sendMonthlyReportEmail(prev);
  });
  $('#btn-email-banner-send').addEventListener('click', () => {
    const prev = shiftMonthKey(getCurrentMonthKey(), -1);
    sendMonthlyReportEmail(prev);
  });
  $('#btn-email-banner-later').addEventListener('click', () => {
    sessionStorage.setItem('hideEmailBanner', '1');
    $('#monthly-email-banner').hidden = true;
  });

  // Auto-update UI events
  $('#set-auto-update').addEventListener('change', (e) => {
    store.updateSettings({ autoCheckUpdates: e.target.checked });
    showToast(e.target.checked ? 'Auto-update checks enabled.' : 'Auto-update checks paused.');
  });
  $('#btn-check-updates').addEventListener('click', () => checkForAppUpdates(true));
  $('#btn-update-now').addEventListener('click', () => startAppUpdate());
  $('#btn-settings-install-update').addEventListener('click', () => startAppUpdate());
  $('#btn-dismiss-update').addEventListener('click', () => {
    $('#update-banner').hidden = true;
  });
}

// ---------- AUTO-UPDATE SYSTEM (ANDROID APK & PWA) ----------
function getInstalledVersion() {
  try {
    if (window.AndroidBridge?.getAppVersion) {
      return window.AndroidBridge.getAppVersion() || APP_VERSION;
    }
  } catch {
    // Fallback below
  }
  return APP_VERSION;
}

function refreshUpdateStatusBox(overrideText = null) {
  const box = $('#update-status-box');
  const installBtn = $('#btn-settings-install-update');
  if (!box || !installBtn) return;
  const ver = getInstalledVersion();
  if (overrideText) {
    box.innerHTML = overrideText;
    installBtn.hidden = !state.updateInfo;
    return;
  }
  if (state.updateInfo?.swWaiting) {
    box.innerHTML = `Current version: <strong>v${escapeHtml(ver)}</strong><br><strong style="color:var(--ok);">A fresh web update is ready to apply!</strong>`;
    installBtn.textContent = 'Reload to Update';
    installBtn.hidden = false;
  } else if (state.updateInfo?.latestTag) {
    const sizeText = state.updateInfo.apkSize ? ` (${formatBytes(state.updateInfo.apkSize)})` : '';
    box.innerHTML = `Current version: <strong>v${escapeHtml(ver)}</strong><br><strong style="color:var(--ok);">New update available: ${escapeHtml(state.updateInfo.latestTag)}${sizeText}</strong>`;
    installBtn.textContent = 'Install Update';
    installBtn.hidden = false;
  } else {
    box.innerHTML = `Current version: <strong>v${escapeHtml(ver)}</strong>`;
    installBtn.hidden = true;
  }
}

function showUpdateBanner(title, subtitle, showProgress = false) {
  $('#update-banner-title').textContent = title;
  $('#update-banner-sub').textContent = subtitle;
  $('#update-progress-wrap').hidden = !showProgress;
  $('#update-banner').hidden = false;
}

function handleUpdateCheckResult(res) {
  const manual = state.isManualUpdateCheck;
  state.isManualUpdateCheck = false;
  const checkBtn = $('#btn-check-updates');
  if (checkBtn) {
    checkBtn.disabled = false;
    checkBtn.textContent = 'Check for Updates';
  }

  if (!res || !res.ok) {
    refreshUpdateStatusBox(
      `Current version: <strong>v${escapeHtml(getInstalledVersion())}</strong><br><span class="hint">Could not check right now (offline or GitHub unreachable).</span>`
    );
    if (manual) showToast('Could not check for updates — check internet.');
    return;
  }

  const current = res.currentVersion || getInstalledVersion();
  const latest = res.latestTag || '';
  if (latest && isNewerVersion(latest, current)) {
    state.updateInfo = {
      latestTag: latest,
      apkUrl: res.apkUrl || '',
      releaseUrl: res.releaseUrl || '',
      notes: res.notes || '',
      apkSize: res.apkSize || 0,
      swWaiting: false,
    };
    const shortNote = res.apkSize ? `Size: ${formatBytes(res.apkSize)}. ` : '';
    showUpdateBanner(
      `Update available: ${latest}`,
      `${shortNote}Tap Update Now to install safely — your offline data stays intact.`
    );
    refreshUpdateStatusBox();
    if (manual) showToast(`Update ${latest} is available!`);
  } else {
    if (!state.updateInfo?.swWaiting) state.updateInfo = null;
    refreshUpdateStatusBox(
      `Current version: <strong>v${escapeHtml(current)}</strong><br><span style="color:var(--ok); font-weight:600;">You are up to date!</span>`
    );
    if (manual) showToast(`Already on the latest version (v${current}).`);
  }
}

window.__onUpdateCheckResult = handleUpdateCheckResult;

window.__onUpdateProgress = (pct, msg) => {
  const btn = $('#btn-update-now');
  const setBtn = $('#btn-settings-install-update');
  if (pct < 0) {
    showUpdateBanner('Update paused', msg || 'Could not download update.', false);
    if (btn) btn.disabled = false;
    if (setBtn) setBtn.disabled = false;
    return;
  }
  showUpdateBanner(`Downloading ${state.updateInfo?.latestTag || 'update'}…`, msg || `${pct}%`, true);
  $('#update-progress-bar').style.width = `${Math.max(2, Math.min(100, pct))}%`;
  if (btn) btn.disabled = pct < 100;
  if (setBtn) setBtn.disabled = pct < 100;
};

async function checkForAppUpdates(manual = false) {
  state.isManualUpdateCheck = manual;
  const checkBtn = $('#btn-check-updates');
  if (manual && checkBtn) {
    checkBtn.disabled = true;
    checkBtn.textContent = 'Checking…';
    refreshUpdateStatusBox(`Current version: <strong>v${escapeHtml(getInstalledVersion())}</strong><br><span class="hint">Checking GitHub Releases…</span>`);
  }

  // Trigger Service Worker check in browser/PWA mode
  if (state.swRegistration) {
    state.swRegistration.update().catch(() => {});
  }

  // Native Android APK update check
  if (window.AndroidBridge?.checkForUpdate) {
    window.AndroidBridge.checkForUpdate(UPDATE_REPO);
    return;
  }

  // Browser / PWA update check via GitHub Releases API (CORS enabled)
  try {
    const resp = await fetch(`https://api.github.com/repos/${UPDATE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const release = await resp.json();
    const apkAsset = (release.assets || []).find((a) => String(a.name || '').toLowerCase().endsWith('.apk'));
    handleUpdateCheckResult({
      ok: true,
      currentVersion: getInstalledVersion(),
      latestTag: release.tag_name || '',
      notes: release.body || '',
      releaseUrl: release.html_url || '',
      apkUrl: apkAsset?.browser_download_url || '',
      apkSize: apkAsset?.size || 0,
    });
  } catch (err) {
    handleUpdateCheckResult({ ok: false, error: err?.message || 'Offline' });
  }
}

function startAppUpdate() {
  const info = state.updateInfo;
  if (!info) return;

  // PWA waiting Service Worker update
  if (info.swWaiting && state.swRegistration?.waiting) {
    state.swRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    showToast('Applying update…');
    return;
  }

  // Android APK in-app download + installer
  if (window.AndroidBridge?.downloadAndInstallUpdate && info.apkUrl) {
    showUpdateBanner(`Downloading ${info.latestTag}…`, 'Preparing update…', true);
    $('#update-progress-bar').style.width = '2%';
    $('#btn-update-now').disabled = true;
    $('#btn-settings-install-update').disabled = true;
    window.AndroidBridge.downloadAndInstallUpdate(info.apkUrl, info.latestTag);
    return;
  }

  // Browser fallback: open GitHub release page / APK download
  const target = info.apkUrl || info.releaseUrl;
  if (target) {
    if (window.AndroidBridge?.openExternal) window.AndroidBridge.openExternal(target);
    else window.open(target, '_blank', 'noopener,noreferrer');
  }
}

// ---------- SERVICE WORKER & PERSISTENT STORAGE ----------
function registerPwa() {
  if (window.AndroidBridge || location.hostname === 'appassets.androidplatform.net') {
    return;
  }
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      location.reload();
    });

    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => {
        state.swRegistration = reg;
        const promptSwUpdate = () => {
          if (reg.waiting && navigator.serviceWorker.controller) {
            state.updateInfo = { ...(state.updateInfo || {}), swWaiting: true, latestTag: state.updateInfo?.latestTag || 'New' };
            showUpdateBanner('New version ready!', 'Tap Update Now to reload with the latest features.');
            refreshUpdateStatusBox();
          }
        };
        promptSwUpdate();
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed') promptSwUpdate();
          });
        });
      })
      .catch((err) => {
        console.warn('Service worker registration skipped:', err);
      });
  }
  navigator.storage?.persist?.().catch(() => {});
}

// Android hardware/gesture Back button integration
window.__rentDiaryBack = () => {
  const openDialogs = [...document.querySelectorAll('dialog[open]')];
  if (openDialogs.length > 0) {
    openDialogs[openDialogs.length - 1].close();
    return 'handled';
  }
  if (state.view !== 'diary') {
    switchView('diary');
    return 'handled';
  }
  return 'exit';
};

// ---------- AUTHENTICATION PANEL (GMAIL LOGIN / REGISTER) ----------
function setAuthError(msg = '') {
  const el = $('#auth-error');
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = '';
  } else {
    el.textContent = msg;
    el.hidden = false;
  }
}

function setAuthTab(mode) {
  setAuthError('');
  const isLogin = mode === 'login';
  const isRegister = mode === 'register';
  const isForgot = mode === 'forgot';

  $('#auth-tabs').hidden = isForgot;
  $('#auth-tabs')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.authTab === mode ? 'true' : 'false'));
  $('#form-login').hidden = !isLogin;
  $('#form-register').hidden = !isRegister;
  $('#form-forgot').hidden = !isForgot;
}

function showAuthScreen(defaultTab = null) {
  const tab = defaultTab || (hasAnyAccount() ? 'login' : 'register');
  setAuthTab(tab);
  $('#auth-screen').hidden = false;
}

function hideAuthScreen() {
  setAuthError('');
  $('#auth-screen').hidden = true;
}

function syncOwnerFromAuthUser(user) {
  if (!user) return;
  const s = store.getSettings();
  const patch = {};
  if (!s.ownerName && user.name) patch.ownerName = user.name;
  if (user.email && s.ownerEmail !== user.email) patch.ownerEmail = user.email;
  if ((!s.propertyName || s.propertyName === 'My Rent Diary') && user.propertyName) {
    patch.propertyName = user.propertyName;
  }
  if (Object.keys(patch).length > 0) store.updateSettings(patch);
}

function bindAuthEvents() {
  $('#auth-tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-auth-tab]');
    if (!btn) return;
    setAuthTab(btn.dataset.authTab);
  });

  $('#btn-show-forgot').addEventListener('click', () => setAuthTab('forgot'));
  $('#btn-back-to-login').addEventListener('click', () => setAuthTab('login'));

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePw);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });

  $('#form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('');
    const email = $('#login-email').value.trim().toLowerCase();
    const password = $('#login-password').value;
    const remember = $('#login-remember').checked;

    // 1. Try real Supabase Cloud login when online
    if (navigator.onLine) {
      try {
        const session = await cloudSignIn({ email, password });
        // Isolate local storage strictly to this account BEFORE reading/syncing anything
        store.switchAccount(email);
        const name = session.user?.user_metadata?.name || store.getSettings().ownerName || email.split('@')[0];
        const propertyName = session.user?.user_metadata?.property_name || store.getSettings().propertyName || '';
        // Mirror local session so offline opens work smoothly later
        try {
          await loginAccount({ email, password, remember });
        } catch {
          try {
            await registerAccount({ name, propertyName, email, password, remember });
          } catch {
            // Existing local account with different password — keep cloud session active
          }
        }
        syncOwnerFromAuthUser({ name, email, propertyName });
        applyTheme(store.getSettings().theme);
        hideAuthScreen();
        renderCurrentView();
        await syncOnSignIn();
        checkMonthlyReportAutoEmail();
        showToast(`Signed in online as ${email}!`);
        if (store.getSettings().autoCheckUpdates !== false) {
          setTimeout(() => checkForAppUpdates(false), 1200);
        }
        return;
      } catch (err) {
        const msg = err?.message || '';
        // Allow local offline account login only if no cloud account or network error
        if (msg.toLowerCase().includes('email not confirmed')) {
          setAuthError('Please open your Gmail inbox and click the Supabase confirmation link first, then Log In.');
          return;
        }
        if (msg.toLowerCase().includes('invalid login')) {
          // Check if they only have an older local offline account
          try {
            const localUser = await loginAccount({ email, password, remember });
            store.switchAccount(email);
            syncOwnerFromAuthUser(localUser);
            applyTheme(store.getSettings().theme);
            hideAuthScreen();
            renderCurrentView();
            checkMonthlyReportAutoEmail();
            showToast(`Signed in locally (offline). Register once to enable cloud sync.`);
            return;
          } catch {
            setAuthError('Incorrect Gmail or password.');
            return;
          }
        }
        setAuthError(msg || 'Could not sign in.');
        return;
      }
    }

    // 2. Offline fallback login
    try {
      const user = await loginAccount({ email, password, remember });
      store.switchAccount(email);
      syncOwnerFromAuthUser(user);
      applyTheme(store.getSettings().theme);
      hideAuthScreen();
      renderCurrentView();
      checkMonthlyReportAutoEmail();
      showToast(`Welcome back, ${user.name}! (Offline)`);
    } catch (err) {
      setAuthError(err.message || 'Could not log in offline.');
    }
  });

  $('#form-register').addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('');
    const name = $('#reg-name').value.trim();
    const propertyName = $('#reg-property').value.trim();
    const email = $('#reg-email').value.trim().toLowerCase();
    const pw = $('#reg-password').value;
    const confirm = $('#reg-confirm').value;
    const recoveryPin = $('#reg-pin').value.trim();
    if (pw !== confirm) {
      setAuthError('Passwords do not match.');
      return;
    }

    try {
      let cloudMsg = '';
      if (navigator.onLine) {
        const res = await cloudSignUp({ email, password: pw, name, propertyName });
        // Always mirror locally for fast offline access
        try {
          await registerAccount({ name, propertyName, email, password: pw, recoveryPin, remember: true });
        } catch {
          // Already registered locally
        }
        if (res.needsEmailConfirm) {
          setAuthTab('login');
          $('#login-email').value = email;
          setAuthError('Account created! Open your Gmail inbox and click the confirmation link, then Log In.');
          return;
        }
        cloudMsg = ' & cloud sync enabled!';
      } else {
        await registerAccount({ name, propertyName, email, password: pw, recoveryPin, remember: true });
      }
      store.switchAccount(email);
      syncOwnerFromAuthUser({ name, email, propertyName });
      applyTheme(store.getSettings().theme);
      hideAuthScreen();
      renderCurrentView();
      if (isCloudSignedIn() && navigator.onLine) {
        syncWithCloud({ manual: false });
      }
      checkMonthlyReportAutoEmail();
      showToast(`Account created for ${email}${cloudMsg}`);
      if (store.getSettings().autoCheckUpdates !== false) {
        setTimeout(() => checkForAppUpdates(false), 1200);
      }
    } catch (err) {
      setAuthError(err.message || 'Could not create account.');
    }
  });

  $('#form-forgot').addEventListener('submit', async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const user = await resetPasswordWithPin({
        email: $('#forgot-email').value,
        recoveryPin: $('#forgot-pin').value,
        newPassword: $('#forgot-new-pw').value,
      });
      syncOwnerFromAuthUser(user);
      hideAuthScreen();
      renderCurrentView();
      showToast(`Password reset! Signed in as ${user.email}.`);
    } catch (err) {
      setAuthError(err.message || 'Could not reset password.');
    }
  });
}

// ---------- AUTOMATED MONTHLY EMAIL REPORT SYSTEM ----------
function getReportRecipientEmail() {
  const user = getCurrentUser() || getCloudSession()?.user;
  const s = store.getSettings();
  return (user?.email || s.ownerEmail || '').trim();
}

function refreshEmailReportStatusBox() {
  const box = $('#email-report-status-box');
  if (!box) return;
  const s = store.getSettings();
  const recipient = getReportRecipientEmail();
  const last = s.lastEmailedReportMonth ? formatMonthLabel(s.lastEmailedReportMonth) : 'Not sent yet';
  box.innerHTML = `
    Recipient Gmail: <strong>${escapeHtml(recipient || 'Add Gmail in Owner Profile')}</strong><br>
    Last emailed report: <strong>${escapeHtml(last)}</strong>
  `;
}

function buildReportEmailText(report) {
  const monthLabel = formatMonthLabel(report.month);
  return `Today is your monthly financial report of ${monthLabel} and the PDF is attached.`;
}

function sendMonthlyReportEmail(monthKey) {
  const settings = store.getSettings();
  const report = store.getMonthlyReport(monthKey);
  const toEmail = getReportRecipientEmail();
  const monthLabel = formatMonthLabel(monthKey);
  const subject = `Monthly Report - ${monthLabel}`;
  const body = buildReportEmailText(report);

  // Mark as prepared/emailed so the monthly auto-banner doesn't keep repeating
  store.updateSettings({ lastEmailedReportMonth: monthKey });
  $('#monthly-email-banner').hidden = true;
  refreshEmailReportStatusBox();

  // 1. Native Android APK: generates real vector PDF and opens Gmail with PDF attached!
  if (window.AndroidBridge?.emailReportPdf) {
    const payload = buildMonthlyReportPdfPayload(report, settings);
    window.AndroidBridge.emailReportPdf(JSON.stringify(payload), toEmail, subject, body);
    return;
  }

  // 2. Browser / PWA: downloads PDF and opens pre-filled email draft
  const { filename, blob } = generateMonthlyReportPdfBlob(report, settings);
  downloadBlob(blob, filename);
  const mailto = `mailto:${encodeURIComponent(toEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  showToast(`Saved ${filename} & opening email draft — attach the PDF and tap Send!`);
  window.location.href = mailto;
}

function checkMonthlyReportAutoEmail() {
  const s = store.getSettings();
  if (s.autoEmailReport === false) return;
  if (sessionStorage.getItem('hideEmailBanner') === '1') return;

  const prevMonth = shiftMonthKey(getCurrentMonthKey(), -1);
  if (s.lastEmailedReportMonth === prevMonth) return;

  // Only prompt when there is data in last month's bills
  const prevBills = store.getBillsForMonth(prevMonth);
  if (prevBills.length === 0) return;

  const recipient = getReportRecipientEmail();
  const label = formatMonthLabel(prevMonth);
  $('#email-banner-title').textContent = `${label} Report Ready to Email`;
  $('#email-banner-sub').textContent = recipient
    ? `Send PDF report directly to ${recipient}.`
    : 'Tap Email PDF to send last month’s report.';
  $('#monthly-email-banner').hidden = false;
}

// ---------- ONLINE CLOUD SYNC (SUPABASE) ----------
let cloudSyncTimer = null;
let cloudSyncBusy = false;

function refreshCloudSyncBox(statusOverride = null) {
  const badge = $('#cloud-status-badge');
  const box = $('#cloud-sync-box');
  if (!badge || !box) return;
  const session = getCloudSession();
  const meta = getCloudMeta();

  if (!session?.user?.id) {
    badge.className = 'badge badge-vacant';
    badge.textContent = 'Offline Only';
    box.innerHTML = 'Not signed into online cloud yet. Tap <strong>Connect / Switch Cloud Account</strong> and log in with your Gmail to save data online.';
    return;
  }

  badge.className = meta.lastError ? 'badge badge-partial' : 'badge badge-paid';
  badge.textContent = meta.lastError ? 'Sync Pending' : 'Online Connected';

  if (statusOverride) {
    box.innerHTML = statusOverride;
    return;
  }

  const last = meta.lastSyncedAt ? new Date(meta.lastSyncedAt).toLocaleString() : 'Not synced yet';
  box.innerHTML = `
    Account: <strong>${escapeHtml(session.user.email)}</strong><br>
    Last synced: <strong>${escapeHtml(last)}</strong>
    ${meta.lastError ? `<br><span style="color:var(--danger);font-size:0.78rem;">${escapeHtml(meta.lastError)}</span>` : ''}
  `;
}

function collectReferencedDocMetas(stateObj) {
  const metas = [];
  for (const r of stateObj?.rooms || []) {
    if (r.activeTenant?.aadhaarPdf?.id) metas.push(r.activeTenant.aadhaarPdf);
    if (r.activeTenant?.aadhaarFront?.id) metas.push(r.activeTenant.aadhaarFront);
    if (r.activeTenant?.aadhaarBack?.id) metas.push(r.activeTenant.aadhaarBack);
    for (const h of r.tenantHistory || []) {
      if (h.aadhaarPdf?.id) metas.push(h.aadhaarPdf);
      if (h.aadhaarFront?.id) metas.push(h.aadhaarFront);
      if (h.aadhaarBack?.id) metas.push(h.aadhaarBack);
    }
  }
  return metas;
}

async function pullFromCloudAndApply(showMessage = false) {
  try {
    const cloud = await pullDiaryFromCloud();
    if (!cloud?.data) {
      if (showMessage) showToast('No online backup found yet — syncing your local data up now.');
      return false;
    }
    const stats = store.replaceStateFromCloud(cloud.data, cloud.updatedAt);
    // Download any Aadhaar files referenced in cloud state that aren't stored locally
    const metas = collectReferencedDocMetas(cloud.data);
    for (const m of metas) {
      const localDoc = await getDoc(m.id).catch(() => null);
      if (!localDoc) {
        const fetched = await downloadDocFromCloud(m).catch(() => null);
        if (fetched) await saveDoc(fetched).catch(() => {});
      }
    }
    setCloudMeta({ lastSyncedAt: new Date().toISOString(), lastError: '' });
    applyTheme(store.getSettings().theme);
    renderCurrentView();
    refreshCloudSyncBox();
    if (showMessage) showToast(`Restored ${stats.rooms} rooms & ${stats.bills} bills from cloud!`);
    return true;
  } catch (err) {
    setCloudMeta({ lastError: err?.message || 'Cloud restore failed' });
    refreshCloudSyncBox();
    if (showMessage) showToast(err?.message || 'Could not restore from cloud.');
    return false;
  }
}

async function syncWithCloud({ manual = false } = {}) {
  if (!isCloudSignedIn()) {
    if (manual) showToast('Sign in with your Gmail cloud account first.');
    return;
  }
  const cloudEmail = String(getCloudSession()?.user?.email || '').trim().toLowerCase();
  if (!store.activeAccount || (cloudEmail && store.activeAccount !== cloudEmail)) {
    return;
  }
  if (!navigator.onLine) {
    if (manual) showToast('You are offline. Changes will auto-sync when online.');
    return;
  }
  if (cloudSyncBusy) return;
  cloudSyncBusy = true;
  if (manual) {
    const btn = $('#btn-cloud-sync-now');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Syncing…';
    }
  }
  try {
    await pushDiaryToCloud(store.state);
    await syncRentersTableToCloud(store.state);
    // Upload ONLY Aadhaar files referenced by this account (never another account's local docs)
    const metas = collectReferencedDocMetas(store.state);
    for (const m of metas) {
      const doc = await getDoc(m.id).catch(() => null);
      if (doc) await uploadDocToCloud(doc).catch(() => {});
    }
    setCloudMeta({ lastError: '' });
    refreshCloudSyncBox();
    if (manual) showToast('Synced all renter info & cloud backup!');
  } catch (err) {
    const msg = err?.message || 'Sync failed';
    setCloudMeta({ lastError: msg });
    refreshCloudSyncBox();
    if (manual) showToast(msg);
  } finally {
    cloudSyncBusy = false;
    const btn = $('#btn-cloud-sync-now');
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Sync Now';
    }
  }
}

async function syncOnSignIn() {
  if (!isCloudSignedIn() || !navigator.onLine) return;
  const cloudEmail = String(getCloudSession()?.user?.email || '').trim().toLowerCase();
  if (cloudEmail && store.activeAccount !== cloudEmail) {
    store.switchAccount(cloudEmail);
  }
  try {
    const cloud = await pullDiaryFromCloud();
    const localStats = store.getStorageStats();
    if (cloud?.data && localStats.rooms === 0 && localStats.bills === 0) {
      // Fresh device or freshly switched account: pull ONLY this user's cloud data
      await pullFromCloudAndApply(true);
      await syncRentersTableToCloud(store.state).catch(() => {});
    } else if (!cloud?.data && (localStats.rooms > 0 || localStats.bills > 0)) {
      // This account already has its own local data and no cloud backup yet
      await syncWithCloud({ manual: false });
      showToast('Backed up your diary & renter info to Supabase Cloud!');
    } else if (cloud?.updatedAt && store.state.updatedAt && cloud.updatedAt > store.state.updatedAt) {
      await pullFromCloudAndApply(false);
      await syncRentersTableToCloud(store.state).catch(() => {});
    } else if (cloud?.data || localStats.rooms > 0 || localStats.bills > 0) {
      await syncWithCloud({ manual: false });
    } else {
      setCloudMeta({ lastSyncedAt: new Date().toISOString(), lastError: '' });
      refreshCloudSyncBox();
    }
  } catch (err) {
    setCloudMeta({ lastError: err?.message || '' });
    refreshCloudSyncBox();
  }
}

function scheduleCloudSync() {
  if (!isCloudSignedIn()) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    syncWithCloud({ manual: false });
  }, 1500);
}

// ---------- INIT ----------
function init() {
  const currentUser = getCurrentUser() || getCloudSession()?.user;
  if (currentUser?.email) {
    store.switchAccount(currentUser.email);
  } else {
    store.clearActiveSessionState();
  }

  applyTheme(store.getSettings().theme);
  setupDialogFallbacks();
  setupUserInvalidAria();
  bindEvents();
  bindAuthEvents();
  store.onChange(() => scheduleCloudSync());
  window.addEventListener('online', () => {
    if (isCloudSignedIn()) syncWithCloud({ manual: false });
  });
  renderCurrentView();
  registerPwa();

  if (!currentUser) {
    showAuthScreen();
  } else {
    hideAuthScreen();
    checkMonthlyReportAutoEmail();
    if (isCloudSignedIn() && navigator.onLine) {
      setTimeout(() => syncWithCloud({ manual: false }), 2500);
    }
    if (store.getSettings().autoCheckUpdates !== false) {
      setTimeout(() => checkForAppUpdates(false), 1500);
    }
  }
}

init();
