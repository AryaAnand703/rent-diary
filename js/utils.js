// RentDiary — Formatting, WhatsApp message builders, and accessibility helpers

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function round2(value) {
  return Math.round((num(value) + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount, currency = '₹') {
  const value = round2(amount);
  const abs = Math.abs(value);
  const locale = currency === '₹' ? 'en-IN' : undefined;
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${value < 0 ? '-' : ''}${currency}${formatted}`;
}

export function getCurrentMonthKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayIso(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function shiftMonthKey(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return getCurrentMonthKey(d);
}

export function formatMonthLabel(monthKey, short = false) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1, 1);
  return new Intl.DateTimeFormat(undefined, {
    month: short ? 'short' : 'long',
    year: short ? '2-digit' : 'numeric',
  }).format(d);
}

export function formatDate(isoDate) {
  if (!isoDate) return '—';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return new Intl.DateTimeFormat(undefined, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function sanitizePhoneDigits(rawPhone, defaultCountryCode = '91') {
  let digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  const cc = String(defaultCountryCode ?? '').replace(/\D/g, '');
  if (digits.length === 10 && cc) {
    digits = cc + digits;
  }
  return digits;
}

export function buildWhatsAppUrl(rawPhone, message, defaultCountryCode = '91') {
  const digits = sanitizePhoneDigits(rawPhone, defaultCountryCode);
  const encoded = encodeURIComponent(message);
  return digits ? `https://wa.me/${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function computeBillNumbers(bill) {
  const baseRent = Math.max(0, num(bill.baseRent));
  const prevMeter = Math.max(0, num(bill.prevMeter));
  const currMeter = Math.max(0, num(bill.currMeter));
  const elecRate = Math.max(0, num(bill.elecRate));
  const useUnits = currMeter >= prevMeter && (bill.currMeter !== '' && bill.currMeter != null);
  const elecUnits = useUnits ? round2(currMeter - prevMeter) : Math.max(0, num(bill.elecUnits));
  const computedElec = round2(elecUnits * elecRate);
  const elecAmount =
    bill.elecAmountOverride != null && bill.elecAmountOverride !== ''
      ? Math.max(0, round2(bill.elecAmountOverride))
      : bill.elecUnits != null && bill.currMeter === '' && bill.prevMeter === ''
        ? Math.max(0, round2(bill.elecAmount))
        : computedElec;
  const waterCharge = Math.max(0, round2(bill.waterCharge));
  const otherCharge = Math.max(0, round2(bill.otherCharge));
  const prevDue = Math.max(0, round2(bill.prevDue));
  const discount = Math.max(0, round2(bill.discount));

  const subtotal = round2(baseRent + elecAmount + waterCharge + otherCharge + prevDue);
  const total = Math.max(0, round2(subtotal - discount));
  const paidAmount = Math.max(0, round2(bill.paidAmount));
  const balance = Math.max(0, round2(total - paidAmount));

  let status = 'pending';
  if (total === 0 || balance === 0) status = 'paid';
  else if (paidAmount > 0) status = 'partial';

  return {
    baseRent,
    prevMeter,
    currMeter,
    elecUnits,
    elecRate,
    elecAmount,
    waterCharge,
    otherCharge,
    prevDue,
    discount,
    subtotal,
    total,
    paidAmount,
    balance,
    status,
  };
}

export function buildBillMessage({ bill, room, settings, mode = 'bill' }) {
  const c = settings.currency || '₹';
  const property = settings.propertyName || 'Room Rent Diary';
  const monthLabel = formatMonthLabel(bill.month);
  const roomNo = bill.roomNumberSnapshot || room?.number || '—';
  const tenantName = bill.tenantNameSnapshot || room?.activeTenant?.name || 'Tenant';
  const calc = computeBillNumbers(bill);
  const lines = [];

  if (mode === 'receipt') {
    lines.push(`*${property}*`);
    lines.push(`*Rent Payment Receipt — ${monthLabel}*`);
    lines.push(`------------------------`);
    lines.push(`Room: *${roomNo}*`);
    lines.push(`Name: ${tenantName}`);
    lines.push(`Total Bill: ${formatMoney(calc.total, c)}`);
    lines.push(`Paid Amount: *${formatMoney(calc.paidAmount, c)}*`);
    if (bill.paidDate) lines.push(`Paid Date: ${formatDate(bill.paidDate)}`);
    if (bill.paymentMode) lines.push(`Mode: ${bill.paymentMode}`);
    lines.push(calc.balance === 0 ? `Balance Due: ${formatMoney(0, c)} (Paid in Full)` : `Remaining Balance: *${formatMoney(calc.balance, c)}*`);
    lines.push(`------------------------`);
    lines.push(`Thank you for your payment!`);
  } else if (mode === 'reminder') {
    lines.push(`Hello ${tenantName},`);
    lines.push(`Gentle reminder for *${monthLabel}* rent for *Room ${roomNo}* (${property}).`);
    lines.push(``);
    lines.push(`Total Bill: ${formatMoney(calc.total, c)}`);
    if (calc.paidAmount > 0) lines.push(`Paid So Far: ${formatMoney(calc.paidAmount, c)}`);
    lines.push(`*Pending Balance: ${formatMoney(calc.balance, c)}*`);
    if (settings.includeUpiInWa && settings.upiId) {
      lines.push(``);
      lines.push(`UPI ID: ${settings.upiId}`);
    }
    if (settings.paymentNote) {
      lines.push(settings.paymentNote);
    }
    if (settings.includeFooterInWa) {
      lines.push(``);
      lines.push(`Please share the payment confirmation once paid. Thank you!`);
    }
  } else {
    lines.push(`*${property}*`);
    lines.push(`*Rent Bill — ${monthLabel}*`);
    lines.push(`------------------------`);
    lines.push(`Room: *${roomNo}*`);
    lines.push(`Name: ${tenantName}`);
    lines.push(``);
    lines.push(`Room Rent: ${formatMoney(calc.baseRent, c)}`);
    if (calc.elecAmount > 0 || (settings.includeMeterInWa && calc.elecUnits > 0)) {
      if (settings.includeMeterInWa && calc.elecRate > 0 && calc.currMeter >= calc.prevMeter && calc.elecUnits > 0) {
        lines.push(`Electricity (${calc.prevMeter} → ${calc.currMeter} = ${calc.elecUnits} units × ${c}${calc.elecRate}): ${formatMoney(calc.elecAmount, c)}`);
      } else {
        lines.push(`Electricity: ${formatMoney(calc.elecAmount, c)}`);
      }
    }
    if (calc.waterCharge > 0) lines.push(`Water / Maint.: ${formatMoney(calc.waterCharge, c)}`);
    if (calc.otherCharge > 0) {
      const label = bill.otherLabel?.trim() || 'Other Charges';
      lines.push(`${label}: ${formatMoney(calc.otherCharge, c)}`);
    }
    if (settings.includePrevDueInWa && calc.prevDue > 0) {
      lines.push(`Previous Due: ${formatMoney(calc.prevDue, c)}`);
    }
    if (calc.discount > 0) lines.push(`Discount: -${formatMoney(calc.discount, c)}`);
    lines.push(`------------------------`);
    lines.push(`*Total Payable: ${formatMoney(calc.total, c)}*`);
    if (calc.paidAmount > 0) {
      lines.push(`Paid: ${formatMoney(calc.paidAmount, c)}`);
      lines.push(`*Balance Due: ${formatMoney(calc.balance, c)}*`);
    }
    if (bill.notes?.trim()) {
      lines.push(`Note: ${bill.notes.trim()}`);
    }
    if (calc.balance > 0 && settings.includeUpiInWa && settings.upiId) {
      lines.push(``);
      lines.push(`Pay via UPI: ${settings.upiId}`);
    }
    if (calc.balance > 0 && settings.paymentNote?.trim()) {
      lines.push(settings.paymentNote.trim());
    }
    if (settings.includeFooterInWa) {
      lines.push(``);
      lines.push(`Thank you!${settings.ownerName ? ` — ${settings.ownerName}` : ''}`);
    }
  }

  return lines.join('\n');
}

export function buildMonthlyReportMessage({ report, settings }) {
  const c = settings.currency || '₹';
  const property = settings.propertyName || 'Room Rent Diary';
  const monthLabel = formatMonthLabel(report.month);
  const pct = report.totalExpected > 0 ? Math.round((report.totalCollected / report.totalExpected) * 100) : 0;

  const lines = [
    `*${property} — Monthly Report*`,
    `Month: *${monthLabel}*`,
    `------------------------`,
    `Expected: ${formatMoney(report.totalExpected, c)}`,
    `Collected: *${formatMoney(report.totalCollected, c)}* (${pct}%)`,
    `Pending: *${formatMoney(report.totalPending, c)}*`,
    `Rooms: ${report.counts.occupied} Occupied / ${report.counts.vacant} Vacant`,
    `Bills: ${report.counts.paid} Paid, ${report.counts.partial} Partial, ${report.counts.pending} Pending`,
    `------------------------`,
  ];

  for (const row of report.rows) {
    if (row.bill) {
      const icon = row.status === 'paid' ? '[PAID]' : row.status === 'partial' ? '[PARTIAL]' : '[PENDING]';
      const balText = row.balance > 0 ? ` | Due ${formatMoney(row.balance, c)}` : '';
      lines.push(`Room ${row.roomNumber} (${row.tenantName}): ${formatMoney(row.total, c)} ${icon}${balText}`);
    } else if (row.isOccupied) {
      lines.push(`Room ${row.roomNumber} (${row.tenantName}): Not billed yet`);
    } else {
      lines.push(`Room ${row.roomNumber}: Vacant`);
    }
  }

  if (report.totalPending > 0) {
    lines.push(`------------------------`);
    lines.push(`Total Pending: *${formatMoney(report.totalPending, c)}*`);
  }

  return lines.join('\n');
}

export function renderBillInvoiceHtml({ bill, room, settings }) {
  const c = settings.currency || '₹';
  const property = settings.propertyName || 'My Rent Diary';
  const monthLabel = formatMonthLabel(bill.month);
  const roomNo = bill.roomNumberSnapshot || room?.number || '—';
  const tenantName = bill.tenantNameSnapshot || room?.activeTenant?.name || 'Tenant';
  const tenantPhone = bill.tenantPhoneSnapshot || room?.activeTenant?.phone || '';
  const calc = computeBillNumbers(bill);
  const docType = calc.balance === 0 ? 'PAYMENT RECEIPT' : 'RENT BILL';
  const stampText = calc.status === 'paid' ? 'PAID' : calc.status === 'partial' ? 'PARTIAL PAID' : 'PENDING';
  const invCode = `RD-${String(bill.month || '').replace('-', '')}-${String(roomNo).replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'RM'}`;
  const issuedDate = formatDate(getTodayIso());

  const rows = [
    `<tr>
      <td><strong>Monthly Room Rent</strong><div class="inv-sub">Room ${escapeHtml(roomNo)} &bull; ${escapeHtml(monthLabel)}</div></td>
      <td class="num tabular">${escapeHtml(formatMoney(calc.baseRent, c))}</td>
    </tr>`,
  ];

  if (calc.elecAmount > 0 || calc.elecUnits > 0) {
    const elecMeta =
      calc.currMeter >= calc.prevMeter && calc.elecUnits > 0
        ? `Meter: ${calc.prevMeter} → ${calc.currMeter} (${calc.elecUnits} units × ${escapeHtml(c)}${calc.elecRate}/unit)`
        : 'Electricity charges';
    rows.push(`<tr>
      <td><strong>Electricity Charges</strong><div class="inv-sub">${elecMeta}</div></td>
      <td class="num tabular">${escapeHtml(formatMoney(calc.elecAmount, c))}</td>
    </tr>`);
  }

  if (calc.waterCharge > 0) {
    rows.push(`<tr>
      <td><strong>Water / Maintenance</strong></td>
      <td class="num tabular">${escapeHtml(formatMoney(calc.waterCharge, c))}</td>
    </tr>`);
  }

  if (calc.otherCharge > 0) {
    rows.push(`<tr>
      <td><strong>${escapeHtml(bill.otherLabel?.trim() || 'Other Charges')}</strong></td>
      <td class="num tabular">${escapeHtml(formatMoney(calc.otherCharge, c))}</td>
    </tr>`);
  }

  if (calc.prevDue > 0) {
    rows.push(`<tr>
      <td><strong>Previous Pending Due</strong><div class="inv-sub">Carried forward from earlier month</div></td>
      <td class="num tabular">${escapeHtml(formatMoney(calc.prevDue, c))}</td>
    </tr>`);
  }

  if (calc.discount > 0) {
    rows.push(`<tr class="inv-discount">
      <td><strong>Discount / Adjustment</strong></td>
      <td class="num tabular">-${escapeHtml(formatMoney(calc.discount, c))}</td>
    </tr>`);
  }

  const roomMetaParts = [room?.type, room?.floor].filter(Boolean).map(escapeHtml).join(' • ');

  return `
    <div class="invoice-paper">
      <div class="inv-header">
        <div>
          <div class="inv-brand">${escapeHtml(property)}</div>
          ${settings.ownerName ? `<div class="inv-owner">Owner: ${escapeHtml(settings.ownerName)}${settings.ownerPhone ? ` &bull; ${escapeHtml(settings.ownerPhone)}` : ''}</div>` : settings.ownerPhone ? `<div class="inv-owner">Phone: ${escapeHtml(settings.ownerPhone)}</div>` : ''}
          ${settings.propertyAddress ? `<div class="inv-owner">${escapeHtml(settings.propertyAddress)}</div>` : ''}
        </div>
        <div class="inv-doc-meta">
          <div class="inv-doc-type">${docType}</div>
          <div class="inv-sub">Bill No: <strong>${escapeHtml(invCode)}</strong></div>
          <div class="inv-sub">Date: ${escapeHtml(issuedDate)}</div>
        </div>
      </div>

      <div class="inv-parties">
        <div>
          <div class="inv-kicker">Billed To</div>
          <div class="inv-tenant">${escapeHtml(tenantName)}</div>
          ${tenantPhone ? `<div class="inv-sub">Phone: ${escapeHtml(tenantPhone)}</div>` : ''}
          ${room?.activeTenant?.moveInDate ? `<div class="inv-sub">Move-in: ${escapeHtml(formatDate(room.activeTenant.moveInDate))}</div>` : ''}
        </div>
        <div class="inv-room-box">
          <div class="inv-kicker">Room Details</div>
          <div class="inv-room-num">Room ${escapeHtml(roomNo)}</div>
          ${roomMetaParts ? `<div class="inv-sub">${roomMetaParts}</div>` : ''}
          <div class="inv-sub">Month: <strong>${escapeHtml(monthLabel)}</strong></div>
        </div>
      </div>

      <table class="inv-table">
        <thead>
          <tr>
            <th>Description</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${rows.join('')}
        </tbody>
      </table>

      <div class="inv-bottom-grid">
        <div class="inv-notes-col">
          <div class="inv-stamp inv-stamp-${calc.status}">${stampText}</div>
          ${
            calc.balance > 0 && settings.upiId
              ? `<div class="inv-pay-box"><strong>Pay via UPI:</strong> ${escapeHtml(settings.upiId)}</div>`
              : ''
          }
          ${
            calc.balance > 0 && settings.paymentNote?.trim()
              ? `<div class="inv-note-line">${escapeHtml(settings.paymentNote.trim())}</div>`
              : ''
          }
          ${
            bill.notes?.trim()
              ? `<div class="inv-note-line"><strong>Note:</strong> ${escapeHtml(bill.notes.trim())}</div>`
              : ''
          }
        </div>

        <div class="inv-totals">
          <div class="inv-total-row">
            <span>Total Payable</span>
            <strong class="tabular">${escapeHtml(formatMoney(calc.total, c))}</strong>
          </div>
          <div class="inv-total-row">
            <span>Paid${bill.paidDate && calc.paidAmount > 0 ? ` (${escapeHtml(formatDate(bill.paidDate))})` : ''}</span>
            <span class="tabular">${escapeHtml(formatMoney(calc.paidAmount, c))}</span>
          </div>
          ${
            calc.paidAmount > 0 && bill.paymentMode
              ? `<div class="inv-total-row inv-sub-row"><span>Payment Mode</span><span>${escapeHtml(bill.paymentMode)}</span></div>`
              : ''
          }
          <div class="inv-total-row inv-balance ${calc.balance === 0 ? 'zero' : ''}">
            <span>Balance Due</span>
            <strong class="tabular">${escapeHtml(formatMoney(calc.balance, c))}</strong>
          </div>
        </div>
      </div>

      <div class="inv-footer">
        <div class="inv-sub">Generated with RentDiary &bull; Offline Room Rent Ledger</div>
        <div class="inv-sig">
          <div class="inv-sig-line"></div>
          <div class="inv-sub">${settings.ownerName ? escapeHtml(settings.ownerName) : 'Owner Signature'}</div>
        </div>
      </div>
    </div>
  `;
}

export function renderMonthlyReportPdfHtml({ report, settings }) {
  const c = settings.currency || '₹';
  const property = settings.propertyName || 'My Rent Diary';
  const monthLabel = formatMonthLabel(report.month);
  const pct = report.totalExpected > 0 ? Math.round((report.totalCollected / report.totalExpected) * 100) : 0;
  const issuedDate = formatDate(getTodayIso());

  const rowsHtml =
    report.rows.length === 0
      ? `<tr><td colspan="5" style="text-align:center; color:#5b706b; padding:0.9rem;">No rooms recorded yet.</td></tr>`
      : report.rows
          .map((r) => {
            const pillLabel =
              r.status === 'paid'
                ? 'Paid'
                : r.status === 'partial'
                  ? 'Partial'
                  : r.status === 'pending'
                    ? 'Pending'
                    : r.status === 'unbilled'
                      ? 'No Bill'
                      : 'Vacant';
            return `
              <tr>
                <td><strong>${escapeHtml(r.roomNumber)}</strong></td>
                <td>${escapeHtml(r.tenantName)}</td>
                <td class="num tabular">${r.bill ? escapeHtml(formatMoney(r.total, c)) : '—'}</td>
                <td class="num tabular">${r.bill ? escapeHtml(formatMoney(r.paidAmount, c)) : '—'}</td>
                <td class="num"><span class="rep-status-pill rep-status-${r.status}">${pillLabel}</span></td>
              </tr>
            `;
          })
          .join('');

  return `
    <div class="invoice-paper">
      <div class="inv-header">
        <div>
          <div class="inv-brand">${escapeHtml(property)}</div>
          ${settings.ownerName ? `<div class="inv-owner">Owner: ${escapeHtml(settings.ownerName)}${settings.ownerPhone ? ` &bull; ${escapeHtml(settings.ownerPhone)}` : ''}</div>` : settings.ownerPhone ? `<div class="inv-owner">Phone: ${escapeHtml(settings.ownerPhone)}</div>` : ''}
          ${settings.propertyAddress ? `<div class="inv-owner">${escapeHtml(settings.propertyAddress)}</div>` : ''}
        </div>
        <div class="inv-doc-meta">
          <div class="inv-doc-type">MONTHLY REPORT</div>
          <div class="inv-sub">Month: <strong>${escapeHtml(monthLabel)}</strong></div>
          <div class="inv-sub">Date: ${escapeHtml(issuedDate)}</div>
        </div>
      </div>

      <div class="rep-kpi-row">
        <div class="rep-kpi-chip"><span>Expected</span><strong class="tabular">${escapeHtml(formatMoney(report.totalExpected, c))}</strong></div>
        <div class="rep-kpi-chip ok"><span>Collected (${pct}%)</span><strong class="tabular">${escapeHtml(formatMoney(report.totalCollected, c))}</strong></div>
        <div class="rep-kpi-chip ${report.totalPending > 0 ? 'danger' : 'ok'}"><span>Pending</span><strong class="tabular">${escapeHtml(formatMoney(report.totalPending, c))}</strong></div>
      </div>

      <div class="inv-sub" style="display:flex; flex-wrap:wrap; gap:0.35rem 0.8rem;">
        <span>Rooms: <strong>${report.counts.occupied} Occupied / ${report.counts.vacant} Vacant</strong></span>
        <span>Bills: <strong>${report.counts.paid} Paid &bull; ${report.counts.partial} Partial &bull; ${report.counts.pending} Pending</strong></span>
      </div>

      <table class="inv-table">
        <thead>
          <tr>
            <th>Room</th>
            <th>Renter</th>
            <th class="num">Total</th>
            <th class="num">Paid</th>
            <th class="num">Status</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>

      <div class="inv-footer">
        <div class="inv-sub">Generated with RentDiary &bull; Offline Room Rent Ledger</div>
        <div class="inv-sig">
          <div class="inv-sig-line"></div>
          <div class="inv-sub">${settings.ownerName ? escapeHtml(settings.ownerName) : 'Owner Signature'}</div>
        </div>
      </div>
    </div>
  `;
}

export function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function isNewerVersion(latestTag, currentVersion) {
  const parse = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0);
  const a = parse(latestTag);
  const b = parse(currentVersion);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export function triggerDownload(filename, content, mimeType) {
  if (window.AndroidBridge?.saveFile) {
    return Boolean(window.AndroidBridge.saveFile(filename, content, mimeType));
  }
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

// Fallback for light-dismiss on browsers without <dialog closedby="any">
export function setupDialogFallbacks() {
  if ('closedBy' in HTMLDialogElement.prototype) return;

  const isOutside = (event, dialog) => {
    const r = dialog.getBoundingClientRect();
    return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom;
  };

  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) dialog.close();
      pressedOutside = false;
    });
  }
}

// Sync aria-invalid and error descriptions with native :user-invalid state
export function setupUserInvalidAria() {
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();
  const supportsUserInvalid = typeof CSS !== 'undefined' && CSS.supports?.('selector(:user-invalid)');

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.append(announcer);
  let announceTimer;
  let announcedField;

  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `));
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const syncAria = (el, announce = false) => {
    if (!el.matches?.('input, select, textarea')) return;
    const invalid = supportsUserInvalid
      ? el.matches(':user-invalid')
      : el.classList.contains('user-invalid-fallback');
    if (invalid) {
      if (announce && el.dataset?.error && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  const updateFallback = (el, force = false) => {
    if (supportsUserInvalid || !el.checkValidity) return;
    const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    if (force || (st.hasInteracted && st.hasBlurred)) {
      el.classList.toggle('user-invalid-fallback', !el.validity.valid);
    }
  };

  document.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));

  document.addEventListener(
    'blur',
    (e) => {
      const el = e.target;
      if (!el.matches?.('input, select, textarea')) return;
      const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      st.hasBlurred = true;
      dirtyState.set(el, st);
      updateFallback(el);
      syncAria(el, true);
    },
    true
  );

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    st.hasInteracted = true;
    dirtyState.set(el, st);
    updateFallback(el);
    syncAria(el, false);
  });

  document.addEventListener(
    'change',
    (e) => {
      const el = e.target;
      if (!el.matches?.('input, select, textarea')) return;
      const st = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
      st.hasInteracted = true;
      dirtyState.set(el, st);
      updateFallback(el);
      syncAria(el, true);
    },
    true
  );

  document.addEventListener(
    'invalid',
    (e) => {
      const el = e.target;
      dirtyState.set(el, { hasInteracted: true, hasBlurred: true });
      updateFallback(el, true);
      announced.add(el);
      syncAria(el, false);
    },
    true
  );

  document.addEventListener(
    'reset',
    (e) => {
      setTimeout(() => {
        for (const el of e.target.elements || []) {
          dirtyState.delete(el);
          el.classList?.remove('user-invalid-fallback');
          syncAria(el, false);
        }
      });
    },
    true
  );
}
