// RentDiary — Zero-dependency offline PDF generator (Canvas A4 -> valid PDF 1.4 binary)

import { computeBillNumbers, formatDate, formatMoney, formatMonthLabel, getTodayIso } from './utils.js';

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function getBillPdfFilename(bill, room) {
  const roomNo = String(bill.roomNumberSnapshot || room?.number || 'Room')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .trim() || 'Room';
  const month = String(bill.month || 'Bill').replace(/[^0-9-]/g, '');
  return `RentBill_Room${roomNo}_${month}.pdf`;
}

export function buildBillPdfPayload(bill, room, settings) {
  const c = settings.currency || '₹';
  const calc = computeBillNumbers(bill);
  const roomNo = String(bill.roomNumberSnapshot || room?.number || '—');
  const monthLabel = formatMonthLabel(bill.month);
  const invCode = `RD-${String(bill.month || '').replace('-', '')}-${roomNo.replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'RM'}`;
  const docType = calc.balance === 0 ? 'PAYMENT RECEIPT' : 'RENT BILL';
  const statusLabel = calc.status === 'paid' ? 'PAID' : calc.status === 'partial' ? 'PARTIAL PAID' : 'PENDING';

  const items = [
    {
      title: 'Monthly Room Rent',
      sub: `Room ${roomNo} • ${monthLabel}`,
      amount: formatMoney(calc.baseRent, c),
      isDiscount: false,
    },
  ];

  if (calc.elecAmount > 0 || calc.elecUnits > 0) {
    const sub =
      calc.currMeter >= calc.prevMeter && calc.elecUnits > 0
        ? `Meter: ${calc.prevMeter} → ${calc.currMeter} (${calc.elecUnits} units × ${c}${calc.elecRate}/unit)`
        : 'Electricity charges';
    items.push({ title: 'Electricity Charges', sub, amount: formatMoney(calc.elecAmount, c), isDiscount: false });
  }
  if (calc.waterCharge > 0) {
    items.push({ title: 'Water / Maintenance', sub: '', amount: formatMoney(calc.waterCharge, c), isDiscount: false });
  }
  if (calc.otherCharge > 0) {
    items.push({
      title: bill.otherLabel?.trim() || 'Other Charges',
      sub: '',
      amount: formatMoney(calc.otherCharge, c),
      isDiscount: false,
    });
  }
  if (calc.prevDue > 0) {
    items.push({
      title: 'Previous Pending Due',
      sub: 'Carried forward from earlier month',
      amount: formatMoney(calc.prevDue, c),
      isDiscount: false,
    });
  }
  if (calc.discount > 0) {
    items.push({
      title: 'Discount / Adjustment',
      sub: '',
      amount: `-${formatMoney(calc.discount, c)}`,
      isDiscount: true,
    });
  }

  return {
    filename: getBillPdfFilename(bill, room),
    propertyName: settings.propertyName || 'My Rent Diary',
    ownerName: settings.ownerName || '',
    ownerPhone: settings.ownerPhone || '',
    propertyAddress: settings.propertyAddress || '',
    docType,
    invCode,
    issuedDate: formatDate(getTodayIso()),
    tenantName: bill.tenantNameSnapshot || room?.activeTenant?.name || 'Tenant',
    tenantPhone: bill.tenantPhoneSnapshot || room?.activeTenant?.phone || '',
    moveInDate: room?.activeTenant?.moveInDate ? formatDate(room.activeTenant.moveInDate) : '',
    roomNo,
    roomMeta: [room?.type, room?.floor].filter(Boolean).join(' • '),
    monthLabel,
    status: calc.status,
    statusLabel,
    items,
    totalText: formatMoney(calc.total, c),
    paidLabel: calc.paidAmount > 0 && bill.paidDate ? `Paid (${formatDate(bill.paidDate)})` : 'Paid Amount',
    paidText: formatMoney(calc.paidAmount, c),
    paymentMode: calc.paidAmount > 0 && bill.paymentMode ? bill.paymentMode : '',
    balanceText: formatMoney(calc.balance, c),
    isPaid: calc.balance === 0,
    upiId: calc.balance > 0 && settings.upiId ? settings.upiId : '',
    paymentNote: calc.balance > 0 && settings.paymentNote?.trim() ? settings.paymentNote.trim() : '',
    billNote: bill.notes?.trim() ? bill.notes.trim() : '',
  };
}

// Wrap a JPEG byte array into a valid single-page A4 PDF (595.28 x 841.89 pt)
export function wrapJpegInPdf(jpegBytes, imgWidth, imgHeight) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [0];
  let len = 0;

  const pushBytes = (arr) => {
    chunks.push(arr);
    len += arr.length;
  };
  const pushStr = (s) => pushBytes(enc.encode(s));

  const pageW = 595.28;
  const pageH = 841.89;
  const drawW = pageW;
  const drawH = pageH;

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // 1: Catalog
  offsets.push(len);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(len);
  pushStr('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');

  // 3: Page
  offsets.push(len);
  pushStr(
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] ` +
      `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`
  );

  // 4: Image XObject (JPEG / DCTDecode)
  offsets.push(len);
  pushStr(
    `4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgWidth} /Height ${imgHeight} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
  );
  pushBytes(jpegBytes);
  pushStr('\nendstream\nendobj\n');

  // 5: Page content stream
  const contentStream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} 0 0 cm\n/Im0 Do\nQ\n`;
  const contentBytes = enc.encode(contentStream);
  offsets.push(len);
  pushStr(`5 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
  pushBytes(contentBytes);
  pushStr('endstream\nendobj\n');

  // Cross-reference table
  const xrefPos = len;
  pushStr(`xref\n0 ${offsets.length}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < offsets.length; i += 1) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let pos = 0;
  for (const ch of chunks) {
    out.set(ch, pos);
    pos += ch.length;
  }
  return out;
}

function dataUrlToBytes(dataUrl) {
  const b64 = dataUrl.split(',')[1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function generateBillPdfBlob(bill, room, settings) {
  const data = buildBillPdfPayload(bill, room, settings);
  const W = 1240;
  const H = 1754;
  const pad = 80;
  const innerW = W - pad * 2;
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Background white paper
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Top accent bar
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, W, 24);

  let y = 96;

  // Header left: Property & Owner
  ctx.fillStyle = '#0f766e';
  ctx.font = `800 48px ${font}`;
  ctx.textAlign = 'left';
  ctx.fillText(data.propertyName, pad, y);
  if (data.ownerName || data.ownerPhone) {
    ctx.fillStyle = '#4f6660';
    ctx.font = `500 22px ${font}`;
    const line = [data.ownerName ? `Owner: ${data.ownerName}` : '', data.ownerPhone ? `Ph: ${data.ownerPhone}` : '']
      .filter(Boolean)
      .join(' • ');
    ctx.fillText(line, pad, y + 34);
  }
  if (data.propertyAddress) {
    ctx.fillStyle = '#5b706b';
    ctx.font = `400 19px ${font}`;
    ctx.fillText(data.propertyAddress.slice(0, 56), pad, y + (data.ownerName || data.ownerPhone ? 60 : 34));
  }

  // Header right: Doc Type, Bill No, Date
  ctx.textAlign = 'right';
  ctx.fillStyle = '#10231f';
  ctx.font = `800 32px ${font}`;
  ctx.fillText(data.docType, W - pad, y - 4);
  ctx.fillStyle = '#4f6660';
  ctx.font = `500 22px ${font}`;
  ctx.fillText(`Bill No: ${data.invCode}`, W - pad, y + 30);
  ctx.fillText(`Date: ${data.issuedDate}`, W - pad, y + 60);

  y += 98;
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();

  // Parties section
  y += 46;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#5b706b';
  ctx.font = `700 18px ${font}`;
  ctx.fillText('BILLED TO', pad, y);

  ctx.fillStyle = '#10231f';
  ctx.font = `700 34px ${font}`;
  ctx.fillText(data.tenantName, pad, y + 42);
  ctx.fillStyle = '#4f6660';
  ctx.font = `500 22px ${font}`;
  let ty = y + 76;
  if (data.tenantPhone) {
    ctx.fillText(`Phone: ${data.tenantPhone}`, pad, ty);
    ty += 32;
  }
  if (data.moveInDate) {
    ctx.fillText(`Move-in: ${data.moveInDate}`, pad, ty);
  }

  // Room card box on right
  const boxW = 360;
  const boxH = 128;
  const boxX = W - pad - boxW;
  drawRoundRect(ctx, boxX, y - 22, boxW, boxH, 16);
  ctx.fillStyle = '#eff6f4';
  ctx.fill();
  ctx.strokeStyle = '#cce0d9';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#5b706b';
  ctx.font = `700 17px ${font}`;
  ctx.fillText('ROOM DETAILS', boxX + 26, y + 10);
  ctx.fillStyle = '#0f766e';
  ctx.font = `800 30px ${font}`;
  ctx.fillText(`Room ${data.roomNo}`, boxX + 26, y + 48);
  ctx.fillStyle = '#4f6660';
  ctx.font = `500 20px ${font}`;
  if (data.roomMeta) {
    ctx.fillText(data.roomMeta, boxX + 26, y + 76);
  }
  ctx.fillText(`Month: ${data.monthLabel}`, boxX + 26, y + (data.roomMeta ? 102 : 80));

  y += 156;

  // Table header
  drawRoundRect(ctx, pad, y, innerW, 56, 10);
  ctx.fillStyle = '#0f766e';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 20px ${font}`;
  ctx.textAlign = 'left';
  ctx.fillText('DESCRIPTION', pad + 24, y + 36);
  ctx.textAlign = 'right';
  ctx.fillText('AMOUNT', W - pad - 24, y + 36);
  y += 56;

  // Item rows
  for (const item of data.items) {
    const rowH = item.sub ? 88 : 66;
    ctx.fillStyle = item.isDiscount ? '#15803d' : '#10231f';
    ctx.font = `700 25px ${font}`;
    ctx.textAlign = 'left';
    ctx.fillText(item.title, pad + 24, y + 38);

    if (item.sub) {
      ctx.fillStyle = '#5b706b';
      ctx.font = `400 20px ${font}`;
      ctx.fillText(item.sub, pad + 24, y + 68);
    }

    ctx.textAlign = 'right';
    ctx.fillStyle = item.isDiscount ? '#15803d' : '#10231f';
    ctx.font = `700 26px ${font}`;
    ctx.fillText(item.amount, W - pad - 24, y + 40);

    y += rowH;
    ctx.strokeStyle = '#dde6e3';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();
  }

  y += 44;

  // Bottom Left: Status Stamp + UPI + Notes
  const leftMaxW = 540;
  let ly = y;
  const stampColors =
    data.status === 'paid'
      ? { border: '#15803d', bg: '#dcfce7', text: '#15803d' }
      : data.status === 'partial'
        ? { border: '#b45309', bg: '#fef3c7', text: '#b45309' }
        : { border: '#b91c1c', bg: '#fee2e2', text: '#b91c1c' };

  ctx.font = `800 24px ${font}`;
  const stW = ctx.measureText(data.statusLabel).width + 48;
  drawRoundRect(ctx, pad, ly, stW, 52, 10);
  ctx.fillStyle = stampColors.bg;
  ctx.fill();
  ctx.strokeStyle = stampColors.border;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = stampColors.text;
  ctx.textAlign = 'left';
  ctx.fillText(data.statusLabel, pad + 24, ly + 35);
  ly += 84;

  if (data.upiId) {
    drawRoundRect(ctx, pad, ly, leftMaxW, 58, 12);
    ctx.fillStyle = '#eef8f5';
    ctx.fill();
    ctx.strokeStyle = '#b6ddd2';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#0f524c';
    ctx.font = `700 22px ${font}`;
    ctx.fillText(`Pay via UPI: ${data.upiId}`, pad + 20, ly + 37);
    ly += 78;
  }

  if (data.paymentNote) {
    ctx.fillStyle = '#4f6660';
    ctx.font = `500 21px ${font}`;
    for (const line of wrapText(ctx, data.paymentNote, leftMaxW)) {
      ctx.fillText(line, pad, ly + 22);
      ly += 30;
    }
    ly += 12;
  }

  if (data.billNote) {
    ctx.fillStyle = '#4f6660';
    ctx.font = `500 21px ${font}`;
    for (const line of wrapText(ctx, `Note: ${data.billNote}`, leftMaxW)) {
      ctx.fillText(line, pad, ly + 22);
      ly += 30;
    }
  }

  // Bottom Right: Totals box
  const totW = 460;
  const totX = W - pad - totW;
  const totH = data.paymentMode ? 240 : 206;
  drawRoundRect(ctx, totX, y, totW, totH, 16);
  ctx.fillStyle = '#f5f9f8';
  ctx.fill();
  ctx.strokeStyle = '#d2e0dc';
  ctx.lineWidth = 2;
  ctx.stroke();

  let ry = y + 48;
  ctx.font = `600 24px ${font}`;
  ctx.fillStyle = '#20332e';
  ctx.textAlign = 'left';
  ctx.fillText('Total Payable', totX + 26, ry);
  ctx.textAlign = 'right';
  ctx.font = `800 26px ${font}`;
  ctx.fillText(data.totalText, totX + totW - 26, ry);

  ry += 46;
  ctx.font = `500 23px ${font}`;
  ctx.fillStyle = '#4f6660';
  ctx.textAlign = 'left';
  ctx.fillText(data.paidLabel, totX + 26, ry);
  ctx.textAlign = 'right';
  ctx.fillText(data.paidText, totX + totW - 26, ry);

  if (data.paymentMode) {
    ry += 34;
    ctx.font = `400 20px ${font}`;
    ctx.textAlign = 'left';
    ctx.fillText('Payment Mode', totX + 26, ry);
    ctx.textAlign = 'right';
    ctx.fillText(data.paymentMode, totX + totW - 26, ry);
  }

  ry += 26;
  ctx.strokeStyle = '#b9cbc5';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(totX + 24, ry);
  ctx.lineTo(totX + totW - 24, ry);
  ctx.stroke();

  ry += 46;
  ctx.font = `800 28px ${font}`;
  ctx.fillStyle = data.isPaid ? '#15803d' : '#b91c1c';
  ctx.textAlign = 'left';
  ctx.fillText('Balance Due', totX + 26, ry);
  ctx.textAlign = 'right';
  ctx.fillText(data.balanceText, totX + totW - 26, ry);

  // Footer + Signature
  const fy = H - 150;
  ctx.strokeStyle = '#cbd5d1';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(pad, fy);
  ctx.lineTo(W - pad, fy);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#607570';
  ctx.font = `500 20px ${font}`;
  ctx.fillText('Generated with RentDiary • Offline Room Rent Ledger', pad, fy + 66);

  ctx.strokeStyle = '#4f6660';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W - pad - 240, fy + 58);
  ctx.lineTo(W - pad, fy + 58);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4f6660';
  ctx.font = `600 20px ${font}`;
  ctx.fillText(data.ownerName || 'Owner Signature', W - pad - 120, fy + 90);

  const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.9));
  const pdfBytes = wrapJpegInPdf(jpegBytes, W, H);
  return {
    filename: data.filename,
    blob: new Blob([pdfBytes], { type: 'application/pdf' }),
    payload: data,
  };
}

export function buildMonthlyReportPdfPayload(report, settings) {
  const c = settings.currency || '₹';
  const monthLabel = formatMonthLabel(report.month);
  const pct = report.totalExpected > 0 ? Math.round((report.totalCollected / report.totalExpected) * 100) : 0;
  return {
    kind: 'report',
    filename: `RentReport_${String(report.month || 'Month').replace(/[^0-9-]/g, '')}.pdf`,
    propertyName: settings.propertyName || 'My Rent Diary',
    ownerName: settings.ownerName || '',
    ownerPhone: settings.ownerPhone || '',
    propertyAddress: settings.propertyAddress || '',
    monthLabel,
    issuedDate: formatDate(getTodayIso()),
    expectedText: formatMoney(report.totalExpected, c),
    collectedText: formatMoney(report.totalCollected, c),
    collectedPct: pct,
    pendingText: formatMoney(report.totalPending, c),
    hasPending: report.totalPending > 0,
    roomsSummary: `Rooms: ${report.counts.occupied} Occupied / ${report.counts.vacant} Vacant`,
    billsSummary: `Bills: ${report.counts.paid} Paid • ${report.counts.partial} Partial • ${report.counts.pending} Pending`,
    rows: report.rows.map((r) => ({
      roomNumber: String(r.roomNumber || '—'),
      tenantName: String(r.tenantName || '—'),
      totalText: r.bill ? formatMoney(r.total, c) : '—',
      paidText: r.bill ? formatMoney(r.paidAmount, c) : '—',
      balanceText: r.bill ? formatMoney(r.balance, c) : '—',
      status: r.status,
      statusLabel:
        r.status === 'paid'
          ? 'PAID'
          : r.status === 'partial'
            ? 'PARTIAL'
            : r.status === 'pending'
              ? 'PENDING'
              : r.status === 'unbilled'
                ? 'NO BILL'
                : 'VACANT',
    })),
  };
}

export function generateMonthlyReportPdfBlob(report, settings) {
  const data = buildMonthlyReportPdfPayload(report, settings);
  const W = 1240;
  const H = 1754;
  const pad = 76;
  const innerW = W - pad * 2;
  const font = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif';

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, W, 24);

  let y = 92;
  ctx.fillStyle = '#0f766e';
  ctx.font = `800 46px ${font}`;
  ctx.textAlign = 'left';
  ctx.fillText(data.propertyName, pad, y);
  if (data.ownerName || data.ownerPhone) {
    ctx.fillStyle = '#4f6660';
    ctx.font = `500 22px ${font}`;
    const line = [data.ownerName ? `Owner: ${data.ownerName}` : '', data.ownerPhone ? `Ph: ${data.ownerPhone}` : '']
      .filter(Boolean)
      .join(' • ');
    ctx.fillText(line, pad, y + 34);
  }
  if (data.propertyAddress) {
    ctx.fillStyle = '#5b706b';
    ctx.font = `400 19px ${font}`;
    ctx.fillText(data.propertyAddress.slice(0, 58), pad, y + (data.ownerName || data.ownerPhone ? 60 : 34));
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#10231f';
  ctx.font = `800 32px ${font}`;
  ctx.fillText('MONTHLY REPORT', W - pad, y - 4);
  ctx.fillStyle = '#4f6660';
  ctx.font = `600 22px ${font}`;
  ctx.fillText(`Month: ${data.monthLabel}`, W - pad, y + 30);
  ctx.font = `400 20px ${font}`;
  ctx.fillText(`Date: ${data.issuedDate}`, W - pad, y + 58);

  y += 98;
  ctx.strokeStyle = '#0f766e';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();

  y += 38;
  const kpiW = (innerW - 36) / 3;
  const kpis = [
    { label: 'TOTAL EXPECTED', value: data.expectedText, color: '#10231f' },
    { label: `COLLECTED (${data.collectedPct}%)`, value: data.collectedText, color: '#15803d' },
    { label: 'PENDING DUE', value: data.pendingText, color: data.hasPending ? '#b91c1c' : '#15803d' },
  ];
  kpis.forEach((k, idx) => {
    const kx = pad + idx * (kpiW + 18);
    drawRoundRect(ctx, kx, y, kpiW, 110, 14);
    ctx.fillStyle = '#f2f7f5';
    ctx.fill();
    ctx.strokeStyle = '#d4e2dd';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#546a64';
    ctx.font = `700 17px ${font}`;
    ctx.fillText(k.label, kx + kpiW / 2, y + 38);
    ctx.fillStyle = k.color;
    ctx.font = `800 32px ${font}`;
    ctx.fillText(k.value, kx + kpiW / 2, y + 82);
  });

  y += 144;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#4f6660';
  ctx.font = `600 21px ${font}`;
  ctx.fillText(`${data.roomsSummary}   •   ${data.billsSummary}`, pad, y);

  y += 32;
  // Ledger Table Header
  drawRoundRect(ctx, pad, y, innerW, 54, 10);
  ctx.fillStyle = '#0f766e';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 18px ${font}`;
  ctx.textAlign = 'left';
  ctx.fillText('ROOM', pad + 18, y + 34);
  ctx.fillText('RENTER', pad + 150, y + 34);
  ctx.textAlign = 'right';
  ctx.fillText('TOTAL', pad + 620, y + 34);
  ctx.fillText('PAID', pad + 780, y + 34);
  ctx.fillText('BALANCE', pad + 940, y + 34);
  ctx.textAlign = 'center';
  ctx.fillText('STATUS', W - pad - 70, y + 34);
  y += 54;

  const maxRows = 18;
  const displayRows = data.rows.slice(0, maxRows);
  for (const r of displayRows) {
    const rowH = 56;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#10231f';
    ctx.font = `700 21px ${font}`;
    ctx.fillText(r.roomNumber.slice(0, 8), pad + 18, y + 36);
    ctx.font = `500 21px ${font}`;
    ctx.fillText(r.tenantName.slice(0, 22), pad + 150, y + 36);
    ctx.textAlign = 'right';
    ctx.font = `600 21px ${font}`;
    ctx.fillText(r.totalText, pad + 620, y + 36);
    ctx.fillStyle = '#15803d';
    ctx.fillText(r.paidText, pad + 780, y + 36);
    ctx.fillStyle = r.status === 'pending' || r.status === 'partial' ? '#b91c1c' : '#4f6660';
    ctx.fillText(r.balanceText, pad + 940, y + 36);

    const badgeColor =
      r.status === 'paid'
        ? '#15803d'
        : r.status === 'partial'
          ? '#b45309'
          : r.status === 'pending'
            ? '#b91c1c'
            : '#5b706b';
    ctx.textAlign = 'center';
    ctx.fillStyle = badgeColor;
    ctx.font = `700 16px ${font}`;
    ctx.fillText(r.statusLabel, W - pad - 70, y + 35);

    y += rowH;
    ctx.strokeStyle = '#dde6e3';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pad, y);
    ctx.lineTo(W - pad, y);
    ctx.stroke();
  }

  if (data.rows.length > maxRows) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#5b706b';
    ctx.font = `500 19px ${font}`;
    ctx.fillText(`+ ${data.rows.length - maxRows} more rooms (export CSV for full sheet)`, pad + 18, y + 32);
  }

  const fy = H - 140;
  ctx.strokeStyle = '#cbd5d1';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(pad, fy);
  ctx.lineTo(W - pad, fy);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#607570';
  ctx.font = `500 20px ${font}`;
  ctx.fillText('Generated with RentDiary • Offline Room Rent Ledger', pad, fy + 62);

  ctx.strokeStyle = '#4f6660';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W - pad - 240, fy + 54);
  ctx.lineTo(W - pad, fy + 54);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4f6660';
  ctx.font = `600 20px ${font}`;
  ctx.fillText(data.ownerName || 'Owner Signature', W - pad - 120, fy + 86);

  const jpegBytes = dataUrlToBytes(canvas.toDataURL('image/jpeg', 0.9));
  const pdfBytes = wrapJpegInPdf(jpegBytes, W, H);
  return {
    filename: data.filename,
    blob: new Blob([pdfBytes], { type: 'application/pdf' }),
    payload: data,
  };
}
