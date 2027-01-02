// RentDiary — Local Offline Storage Engine (localStorage)

import {
  uid,
  num,
  round2,
  getCurrentMonthKey,
  getTodayIso,
  shiftMonthKey,
  computeBillNumbers,
  csvEscape,
} from './utils.js';

const STORAGE_KEY = 'rentdiary_v1';
const ACCOUNT_KEY_PREFIX = 'rentdiary_v1__';
const LEGACY_MIGRATED_KEY = 'rentdiary_legacy_migrated_for_v1';
const SCHEMA_VERSION = 1;

function normalizeEmailKey(email) {
  return String(email || '').trim().toLowerCase();
}

function getAccountStorageKey(email) {
  const norm = normalizeEmailKey(email);
  if (!norm) return null;
  return ACCOUNT_KEY_PREFIX + norm.replace(/[^a-z0-9]/g, '_');
}

export function createDefaultSettings() {
  return {
    propertyName: 'My Rent Diary',
    ownerName: '',
    ownerPhone: '',
    ownerEmail: '',
    propertyAddress: '',
    currency: '₹',
    countryCode: '91',
    defaultElecRate: 8,
    defaultWaterCharge: 0,
    upiId: '',
    paymentNote: 'Please pay by the 5th of every month.',
    includeMeterInWa: true,
    includePrevDueInWa: true,
    includeUpiInWa: true,
    includeFooterInWa: true,
    theme: 'light', // 'light' | 'dark' | 'system'
    themeExplicit: false,
    autoCheckUpdates: true,
    autoEmailReport: true,
    lastEmailedReportMonth: '',
  };
}

export function createEmptyState() {
  return {
    version: SCHEMA_VERSION,
    settings: createDefaultSettings(),
    rooms: [],
    bills: [],
    updatedAt: new Date().toISOString(),
  };
}

function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return createEmptyState();
  const mergedSettings = { ...createDefaultSettings(), ...(raw.settings || {}) };
  // Migrate older saved data that defaulted to 'system' dark mode to crisp light mode once
  if (!mergedSettings.themeExplicit && mergedSettings.theme !== 'dark') {
    mergedSettings.theme = 'light';
  }
  return {
    version: SCHEMA_VERSION,
    settings: mergedSettings,
    rooms: Array.isArray(raw.rooms)
      ? raw.rooms.map((r) => ({
          ...r,
          id: r.id || uid('room'),
          number: String(r.number ?? '').trim(),
          floor: String(r.floor ?? '').trim(),
          type: String(r.type ?? 'Room').trim(),
          baseRent: Math.max(0, num(r.baseRent)),
          elecRate: Math.max(0, num(r.elecRate, 8)),
          waterCharge: Math.max(0, num(r.waterCharge, 0)),
          lastMeterReading: Math.max(0, num(r.lastMeterReading, 0)),
          notes: String(r.notes ?? ''),
          activeTenant: r.activeTenant || null,
          tenantHistory: Array.isArray(r.tenantHistory) ? r.tenantHistory : [],
        }))
      : [],
    bills: Array.isArray(raw.bills)
      ? raw.bills.map((b) => ({
          ...b,
          id: b.id || uid('bill'),
          month: String(b.month || getCurrentMonthKey()),
        }))
      : [],
    updatedAt: raw.updatedAt || new Date().toISOString(),
  };
}

class RentStore {
  constructor() {
    this.activeAccount = null;
    this.storageKey = null;
    this.state = createEmptyState();
    this.listeners = new Set();
  }

  switchAccount(email) {
    const norm = normalizeEmailKey(email);
    const key = getAccountStorageKey(norm);
    if (!norm || !key) {
      this.clearActiveSessionState();
      return this.state;
    }

    this.activeAccount = norm;
    this.storageKey = key;

    // Load strictly this account's local data first
    let existingRaw = null;
    try {
      existingRaw = localStorage.getItem(key);
    } catch {
      existingRaw = null;
    }

    if (existingRaw) {
      try {
        this.state = normalizeState(JSON.parse(existingRaw));
        return this.state;
      } catch {
        this.state = createEmptyState();
        return this.state;
      }
    }

    // One-time safe migration from legacy single-key storage ONLY if ownerEmail matches this account
    try {
      const migratedFor = normalizeEmailKey(localStorage.getItem(LEGACY_MIGRATED_KEY));
      const legacyText = localStorage.getItem(STORAGE_KEY);
      if (legacyText && (!migratedFor || migratedFor === norm)) {
        const legacyParsed = JSON.parse(legacyText);
        const legacyOwnerEmail = normalizeEmailKey(legacyParsed?.settings?.ownerEmail);
        if (legacyOwnerEmail && legacyOwnerEmail === norm) {
          this.state = normalizeState(legacyParsed);
          localStorage.setItem(key, JSON.stringify(this.state));
          localStorage.setItem(LEGACY_MIGRATED_KEY, norm);
          return this.state;
        }
      }
    } catch {
      // Ignore legacy parse errors and start cleanly
    }

    this.state = createEmptyState();
    return this.state;
  }

  clearActiveSessionState() {
    this.activeAccount = null;
    this.storageKey = null;
    this.state = createEmptyState();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  load() {
    if (!this.storageKey) return createEmptyState();
    try {
      const text = localStorage.getItem(this.storageKey);
      if (!text) return createEmptyState();
      return normalizeState(JSON.parse(text));
    } catch {
      return createEmptyState();
    }
  }

  save({ silent = false } = {}) {
    this.state.updatedAt = new Date().toISOString();
    if (!this.storageKey) return true;
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
      if (!silent) {
        for (const fn of this.listeners) {
          try {
            fn(this.state);
          } catch {
            // Keep save reliable even if a listener fails
          }
        }
      }
      return true;
    } catch (err) {
      console.error('Failed to save to localStorage:', err);
      throw new Error('Phone storage is full or unavailable. Please export a backup first.');
    }
  }

  replaceStateFromCloud(cloudState, cloudUpdatedAt = null) {
    this.state = normalizeState(cloudState);
    if (cloudUpdatedAt) this.state.updatedAt = cloudUpdatedAt;
    if (this.storageKey) {
      localStorage.setItem(this.storageKey, JSON.stringify(this.state));
    }
    return this.getStorageStats();
  }

  getSettings() {
    return this.state.settings;
  }

  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    this.save();
    return this.state.settings;
  }

  getRooms() {
    return [...this.state.rooms].sort((a, b) =>
      a.number.localeCompare(b.number, undefined, { numeric: true, sensitivity: 'base' })
    );
  }

  getRoomById(id) {
    return this.state.rooms.find((r) => r.id === id) || null;
  }

  upsertRoom(data) {
    const existing = data.id ? this.getRoomById(data.id) : null;
    if (existing) {
      Object.assign(existing, {
        number: data.number.trim(),
        floor: (data.floor || '').trim(),
        type: (data.type || 'Room').trim(),
        baseRent: Math.max(0, round2(data.baseRent)),
        elecRate: Math.max(0, round2(data.elecRate)),
        waterCharge: Math.max(0, round2(data.waterCharge)),
        lastMeterReading: Math.max(0, round2(data.lastMeterReading)),
        notes: (data.notes || '').trim(),
      });
      this.save();
      return existing;
    }

    const room = {
      id: uid('room'),
      number: data.number.trim(),
      floor: (data.floor || '').trim(),
      type: (data.type || 'Room').trim(),
      baseRent: Math.max(0, round2(data.baseRent)),
      elecRate: Math.max(0, round2(data.elecRate)),
      waterCharge: Math.max(0, round2(data.waterCharge)),
      lastMeterReading: Math.max(0, round2(data.lastMeterReading)),
      notes: (data.notes || '').trim(),
      activeTenant: null,
      tenantHistory: [],
      createdAt: new Date().toISOString(),
    };
    this.state.rooms.push(room);
    this.save();
    return room;
  }

  deleteRoom(roomId) {
    this.state.rooms = this.state.rooms.filter((r) => r.id !== roomId);
    this.state.bills = this.state.bills.filter((b) => b.roomId !== roomId);
    this.save();
  }

  saveTenant(roomId, tenantData) {
    const room = this.getRoomById(roomId);
    if (!room) throw new Error('Room not found');
    const existing = room.activeTenant;
    room.activeTenant = {
      id: existing?.id || uid('tenant'),
      name: tenantData.name.trim(),
      fatherName: (tenantData.fatherName !== undefined ? tenantData.fatherName : existing?.fatherName || '').trim(),
      fatherPhone: (tenantData.fatherPhone !== undefined ? tenantData.fatherPhone : existing?.fatherPhone || '').trim(),
      phone: (tenantData.phone || '').trim(),
      address: (tenantData.address || '').trim(),
      moveInDate: tenantData.moveInDate || getTodayIso(),
      deposit: Math.max(0, round2(tenantData.deposit)),
      occupants: Math.max(1, parseInt(tenantData.occupants, 10) || 1),
      idProofNote: (tenantData.idProofNote || '').trim(),
      emergencyContact: (tenantData.emergencyContact || '').trim(),
      aadhaarPdf: tenantData.aadhaarPdf !== undefined ? tenantData.aadhaarPdf : existing?.aadhaarPdf || null,
      aadhaarFront: tenantData.aadhaarFront !== undefined ? tenantData.aadhaarFront : existing?.aadhaarFront || null,
      aadhaarBack: tenantData.aadhaarBack !== undefined ? tenantData.aadhaarBack : existing?.aadhaarBack || null,
    };
    this.save();
    return room.activeTenant;
  }

  moveOutTenant(roomId, moveOutDate = getTodayIso(), note = '') {
    const room = this.getRoomById(roomId);
    if (!room || !room.activeTenant) return;
    room.tenantHistory.unshift({
      ...room.activeTenant,
      moveOutDate,
      moveOutNote: note.trim(),
    });
    room.activeTenant = null;
    this.save();
  }

  getBillsForRoom(roomId) {
    return this.state.bills
      .filter((b) => b.roomId === roomId)
      .sort((a, b) => b.month.localeCompare(a.month));
  }

  getAllRenters(includePast = false) {
    const rooms = this.getRooms();
    const list = [];
    for (const room of rooms) {
      if (room.activeTenant) {
        list.push({
          roomId: room.id,
          roomNumber: room.number,
          roomType: room.type,
          floor: room.floor,
          baseRent: room.baseRent,
          isActive: true,
          tenant: room.activeTenant,
          historyIndex: -1,
        });
      }
      if (includePast && Array.isArray(room.tenantHistory)) {
        room.tenantHistory.forEach((past, idx) => {
          list.push({
            roomId: room.id,
            roomNumber: room.number,
            roomType: room.type,
            floor: room.floor,
            baseRent: room.baseRent,
            isActive: false,
            tenant: past,
            historyIndex: idx,
          });
        });
      }
    }
    return list;
  }

  getBillsForMonth(monthKey) {
    return this.state.bills.filter((b) => b.month === monthKey);
  }

  getBillById(billId) {
    return this.state.bills.find((b) => b.id === billId) || null;
  }

  getBillForRoomMonth(roomId, monthKey) {
    return this.state.bills.find((b) => b.roomId === roomId && b.month === monthKey) || null;
  }

  getCarryForwardForRoom(roomId, monthKey) {
    const room = this.getRoomById(roomId);
    const earlierBills = this.state.bills
      .filter((b) => b.roomId === roomId && b.month < monthKey)
      .sort((a, b) => b.month.localeCompare(a.month));

    const latest = earlierBills[0];
    if (!latest) {
      return {
        prevMeter: room ? room.lastMeterReading : 0,
        prevDue: 0,
      };
    }

    const calc = computeBillNumbers(latest);
    return {
      prevMeter: calc.currMeter > 0 ? calc.currMeter : room?.lastMeterReading || 0,
      prevDue: calc.balance,
    };
  }

  upsertBill(billInput) {
    const room = this.getRoomById(billInput.roomId);
    if (!room) throw new Error('Please choose a valid room.');

    const existing = billInput.id
      ? this.getBillById(billInput.id)
      : this.getBillForRoomMonth(billInput.roomId, billInput.month);

    const normalized = {
      roomId: room.id,
      roomNumberSnapshot: room.number,
      tenantNameSnapshot: (billInput.tenantNameSnapshot || room.activeTenant?.name || 'Tenant').trim(),
      tenantPhoneSnapshot: (billInput.tenantPhoneSnapshot ?? room.activeTenant?.phone ?? '').trim(),
      month: billInput.month,
      baseRent: Math.max(0, round2(billInput.baseRent)),
      prevMeter: Math.max(0, round2(billInput.prevMeter)),
      currMeter: billInput.currMeter === '' || billInput.currMeter == null ? '' : Math.max(0, round2(billInput.currMeter)),
      elecRate: Math.max(0, round2(billInput.elecRate)),
      elecUnits: Math.max(0, round2(billInput.elecUnits)),
      elecAmount: Math.max(0, round2(billInput.elecAmount)),
      elecAmountOverride:
        billInput.elecAmountOverride === '' || billInput.elecAmountOverride == null
          ? null
          : Math.max(0, round2(billInput.elecAmountOverride)),
      waterCharge: Math.max(0, round2(billInput.waterCharge)),
      otherCharge: Math.max(0, round2(billInput.otherCharge)),
      otherLabel: (billInput.otherLabel || '').trim(),
      prevDue: Math.max(0, round2(billInput.prevDue)),
      discount: Math.max(0, round2(billInput.discount)),
      paidAmount: Math.max(0, round2(billInput.paidAmount)),
      paidDate: billInput.paidDate || '',
      paymentMode: billInput.paymentMode || 'Cash',
      notes: (billInput.notes || '').trim(),
      updatedAt: new Date().toISOString(),
    };

    const calc = computeBillNumbers(normalized);
    normalized.elecUnits = calc.elecUnits;
    normalized.elecAmount = calc.elecAmount;
    normalized.total = calc.total;
    normalized.status = calc.status;

    let saved;
    if (existing) {
      Object.assign(existing, normalized);
      saved = existing;
    } else {
      saved = {
        id: uid('bill'),
        ...normalized,
        createdAt: new Date().toISOString(),
      };
      this.state.bills.push(saved);
    }

    // Keep room's last meter reading up to date when currMeter is higher
    if (normalized.currMeter !== '' && normalized.currMeter >= room.lastMeterReading) {
      room.lastMeterReading = normalized.currMeter;
    }

    this.save();
    return saved;
  }

  recordPayment(billId, { amount, mode, date, notes }) {
    const bill = this.getBillById(billId);
    if (!bill) throw new Error('Bill not found.');
    bill.paidAmount = Math.max(0, round2(amount));
    bill.paymentMode = mode || bill.paymentMode || 'Cash';
    bill.paidDate = date || getTodayIso();
    if (typeof notes === 'string') bill.notes = notes.trim();
    const calc = computeBillNumbers(bill);
    bill.total = calc.total;
    bill.status = calc.status;
    bill.updatedAt = new Date().toISOString();
    this.save();
    return bill;
  }

  deleteBill(billId) {
    this.state.bills = this.state.bills.filter((b) => b.id !== billId);
    this.save();
  }

  generateBillsForMonth(monthKey) {
    let created = 0;
    const rooms = this.getRooms().filter((r) => r.activeTenant);
    for (const room of rooms) {
      if (this.getBillForRoomMonth(room.id, monthKey)) continue;
      const carry = this.getCarryForwardForRoom(room.id, monthKey);
      this.upsertBill({
        roomId: room.id,
        month: monthKey,
        baseRent: room.baseRent,
        prevMeter: carry.prevMeter,
        currMeter: '',
        elecRate: room.elecRate,
        elecUnits: 0,
        elecAmount: 0,
        waterCharge: room.waterCharge,
        otherCharge: 0,
        otherLabel: '',
        prevDue: carry.prevDue,
        discount: 0,
        paidAmount: 0,
        paidDate: '',
        paymentMode: 'Cash',
        notes: '',
      });
      created += 1;
    }
    return created;
  }

  getMonthlyReport(monthKey) {
    const rooms = this.getRooms();
    const monthBills = this.getBillsForMonth(monthKey);
    const billsByRoom = new Map(monthBills.map((b) => [b.roomId, b]));

    let totalExpected = 0;
    let totalCollected = 0;
    let totalPending = 0;
    let totalRent = 0;
    let totalElec = 0;
    let totalElecUnits = 0;
    let totalWater = 0;
    let totalOther = 0;
    let totalPrevDue = 0;
    let totalDiscount = 0;

    const byMode = {
      Cash: 0,
      UPI: 0,
      'Bank Transfer': 0,
      Other: 0,
    };

    const counts = {
      totalRooms: rooms.length,
      occupied: 0,
      vacant: 0,
      billed: 0,
      unbilled: 0,
      paid: 0,
      partial: 0,
      pending: 0,
    };

    const rows = [];
    const seenBillIds = new Set();

    for (const room of rooms) {
      const isOccupied = Boolean(room.activeTenant);
      if (isOccupied) counts.occupied += 1;
      else counts.vacant += 1;

      const bill = billsByRoom.get(room.id) || null;
      if (bill) {
        seenBillIds.add(bill.id);
        const calc = computeBillNumbers(bill);
        counts.billed += 1;
        counts[calc.status] += 1;

        totalExpected += calc.total;
        totalCollected += Math.min(calc.paidAmount, calc.total);
        totalPending += calc.balance;
        totalRent += calc.baseRent;
        totalElec += calc.elecAmount;
        totalElecUnits += calc.elecUnits;
        totalWater += calc.waterCharge;
        totalOther += calc.otherCharge;
        totalPrevDue += calc.prevDue;
        totalDiscount += calc.discount;

        if (calc.paidAmount > 0) {
          const modeKey = byMode[bill.paymentMode] !== undefined ? bill.paymentMode : 'Other';
          byMode[modeKey] = round2(byMode[modeKey] + calc.paidAmount);
        }

        rows.push({
          roomId: room.id,
          roomNumber: room.number,
          tenantName: bill.tenantNameSnapshot || room.activeTenant?.name || 'Tenant',
          tenantPhone: bill.tenantPhoneSnapshot || room.activeTenant?.phone || '',
          isOccupied,
          room,
          bill,
          ...calc,
        });
      } else {
        if (isOccupied) counts.unbilled += 1;
        rows.push({
          roomId: room.id,
          roomNumber: room.number,
          tenantName: room.activeTenant?.name || 'Vacant',
          tenantPhone: room.activeTenant?.phone || '',
          isOccupied,
          room,
          bill: null,
          baseRent: room.baseRent,
          elecUnits: 0,
          elecAmount: 0,
          waterCharge: 0,
          otherCharge: 0,
          prevDue: 0,
          discount: 0,
          total: 0,
          paidAmount: 0,
          balance: 0,
          status: isOccupied ? 'unbilled' : 'vacant',
        });
      }
    }

    // Include any historical bills whose room was removed later (safety)
    for (const bill of monthBills) {
      if (seenBillIds.has(bill.id)) continue;
      const calc = computeBillNumbers(bill);
      counts.billed += 1;
      counts[calc.status] += 1;
      totalExpected += calc.total;
      totalCollected += Math.min(calc.paidAmount, calc.total);
      totalPending += calc.balance;
      rows.push({
        roomId: bill.roomId,
        roomNumber: bill.roomNumberSnapshot || '—',
        tenantName: bill.tenantNameSnapshot || 'Tenant',
        tenantPhone: bill.tenantPhoneSnapshot || '',
        isOccupied: false,
        room: null,
        bill,
        ...calc,
      });
    }

    return {
      month: monthKey,
      totalExpected: round2(totalExpected),
      totalCollected: round2(totalCollected),
      totalPending: round2(totalPending),
      totalRent: round2(totalRent),
      totalElec: round2(totalElec),
      totalElecUnits: round2(totalElecUnits),
      totalWater: round2(totalWater),
      totalOther: round2(totalOther),
      totalPrevDue: round2(totalPrevDue),
      totalDiscount: round2(totalDiscount),
      byMode,
      counts,
      rows,
    };
  }

  getTrendData(endMonthKey, count = 6) {
    const items = [];
    for (let i = count - 1; i >= 0; i -= 1) {
      const m = shiftMonthKey(endMonthKey, -i);
      const rep = this.getMonthlyReport(m);
      items.push({
        month: m,
        expected: rep.totalExpected,
        collected: rep.totalCollected,
      });
    }
    return items;
  }

  buildMonthlyCsv(monthKey) {
    const rep = this.getMonthlyReport(monthKey);
    const header = [
      'Month',
      'Room',
      'Renter Name',
      'Phone',
      'Base Rent',
      'Prev Meter',
      'Curr Meter',
      'Elec Units',
      'Elec Amount',
      'Water/Maint',
      'Other',
      'Prev Due',
      'Discount',
      'Total Bill',
      'Paid Amount',
      'Balance Due',
      'Status',
      'Paid Date',
      'Payment Mode',
      'Notes',
    ];
    const lines = [header.map(csvEscape).join(',')];
    for (const r of rep.rows) {
      const b = r.bill;
      lines.push(
        [
          monthKey,
          r.roomNumber,
          r.tenantName,
          r.tenantPhone,
          b ? r.baseRent : '',
          b ? r.prevMeter : '',
          b && b.currMeter !== '' ? r.currMeter : '',
          b ? r.elecUnits : '',
          b ? r.elecAmount : '',
          b ? r.waterCharge : '',
          b ? r.otherCharge : '',
          b ? r.prevDue : '',
          b ? r.discount : '',
          b ? r.total : '',
          b ? r.paidAmount : '',
          b ? r.balance : '',
          r.status.toUpperCase(),
          b?.paidDate || '',
          b?.paymentMode || '',
          b?.notes || '',
        ]
          .map(csvEscape)
          .join(',')
      );
    }
    lines.push(
      [
        monthKey,
        'TOTAL',
        '',
        '',
        rep.totalRent,
        '',
        '',
        rep.totalElecUnits,
        rep.totalElec,
        rep.totalWater,
        rep.totalOther,
        rep.totalPrevDue,
        rep.totalDiscount,
        rep.totalExpected,
        rep.totalCollected,
        rep.totalPending,
        '',
        '',
        '',
        '',
      ]
        .map(csvEscape)
        .join(',')
    );
    // UTF-8 BOM for proper spreadsheet display
    return '\uFEFF' + lines.join('\r\n');
  }

  getStorageStats() {
    let bytes = 0;
    try {
      const raw = this.storageKey ? localStorage.getItem(this.storageKey) || '' : '';
      bytes = new Blob([raw]).size;
    } catch {
      bytes = 0;
    }
    return {
      rooms: this.state.rooms.length,
      tenants: this.state.rooms.filter((r) => r.activeTenant).length,
      bills: this.state.bills.length,
      bytes,
      updatedAt: this.state.updatedAt,
    };
  }

  exportBackupJson() {
    return JSON.stringify(
      {
        app: 'RentDiary',
        exportedAt: new Date().toISOString(),
        data: this.state,
      },
      null,
      2
    );
  }

  importBackupJson(jsonText) {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('This file is not valid JSON.');
    }
    const candidate = parsed?.data && parsed.data.rooms ? parsed.data : parsed;
    if (!candidate || !Array.isArray(candidate.rooms) || !Array.isArray(candidate.bills)) {
      throw new Error('Invalid backup file format. Expected RentDiary backup data.');
    }
    this.state = normalizeState(candidate);
    this.save();
    return this.getStorageStats();
  }

  clearAll() {
    const keepSettings = this.state.settings;
    this.state = createEmptyState();
    this.state.settings = keepSettings;
    this.save();
  }

  loadSampleData(currentMonth = getCurrentMonthKey()) {
    const prevMonth = shiftMonthKey(currentMonth, -1);
    this.state.settings = {
      ...this.state.settings,
      propertyName: this.state.settings.propertyName === 'My Rent Diary' ? 'Sunrise Residency' : this.state.settings.propertyName,
      ownerName: this.state.settings.ownerName || 'Rajesh Sharma',
      upiId: this.state.settings.upiId || 'sunrise.rent@upi',
    };

    const r1 = {
      id: uid('room'),
      number: '101',
      floor: 'Ground',
      type: '1BHK',
      baseRent: 7500,
      elecRate: 8,
      waterCharge: 200,
      lastMeterReading: 1245,
      notes: 'Corner room, balcony',
      activeTenant: {
        id: uid('tenant'),
        name: 'Amit Verma',
        phone: '9876543210',
        address: '14 Station Road, Boring Canal, Patna, Bihar 800001',
        moveInDate: '2026-04-01',
        deposit: 15000,
        occupants: 2,
        idProofNote: 'Aadhaar ending 4821',
        emergencyContact: '9876500001',
      },
      tenantHistory: [],
      createdAt: new Date().toISOString(),
    };
    const r2 = {
      id: uid('room'),
      number: '102',
      floor: 'Ground',
      type: 'Single Room',
      baseRent: 4500,
      elecRate: 8,
      waterCharge: 150,
      lastMeterReading: 860,
      notes: 'Attached bath',
      activeTenant: {
        id: uid('tenant'),
        name: 'Priya Singh',
        phone: '9812345678',
        address: '28 Civil Lines, Near Gandhi Park, Prayagraj, UP 211001',
        moveInDate: '2026-06-10',
        deposit: 9000,
        occupants: 1,
        idProofNote: 'PAN verified',
        emergencyContact: '',
      },
      tenantHistory: [],
      createdAt: new Date().toISOString(),
    };
    const r3 = {
      id: uid('room'),
      number: '201',
      floor: '1st Floor',
      type: '2BHK',
      baseRent: 11000,
      elecRate: 8,
      waterCharge: 300,
      lastMeterReading: 2180,
      notes: 'Parking included',
      activeTenant: {
        id: uid('tenant'),
        name: 'Rahul Nair',
        phone: '9988776655',
        address: '7 MG Road, Indiranagar, Bengaluru, Karnataka 560038',
        moveInDate: '2026-01-05',
        deposit: 22000,
        occupants: 3,
        idProofNote: 'Aadhaar ending 9034',
        emergencyContact: '',
      },
      tenantHistory: [],
      createdAt: new Date().toISOString(),
    };
    const r4 = {
      id: uid('room'),
      number: '202',
      floor: '1st Floor',
      type: 'Single Room',
      baseRent: 4800,
      elecRate: 8,
      waterCharge: 150,
      lastMeterReading: 510,
      notes: 'Freshly painted, ready to rent',
      activeTenant: null,
      tenantHistory: [],
      createdAt: new Date().toISOString(),
    };

    this.state.rooms = [r1, r2, r3, r4];
    this.state.bills = [];

    // Previous month bills (mostly paid, small pending for Amit)
    this.upsertBill({
      roomId: r1.id,
      month: prevMonth,
      baseRent: 7500,
      prevMeter: 1150,
      currMeter: 1200,
      elecRate: 8,
      waterCharge: 200,
      paidAmount: 7600,
      paidDate: `${prevMonth}-07`,
      paymentMode: 'UPI',
      notes: '500 due next month',
    });
    this.upsertBill({
      roomId: r2.id,
      month: prevMonth,
      baseRent: 4500,
      prevMeter: 790,
      currMeter: 825,
      elecRate: 8,
      waterCharge: 150,
      paidAmount: 4930,
      paidDate: `${prevMonth}-04`,
      paymentMode: 'Cash',
    });
    this.upsertBill({
      roomId: r3.id,
      month: prevMonth,
      baseRent: 11000,
      prevMeter: 2050,
      currMeter: 2115,
      elecRate: 8,
      waterCharge: 300,
      paidAmount: 11820,
      paidDate: `${prevMonth}-05`,
      paymentMode: 'Bank Transfer',
    });

    // Current month bills (mix of paid, partial, pending)
    this.upsertBill({
      roomId: r1.id,
      month: currentMonth,
      baseRent: 7500,
      prevMeter: 1200,
      currMeter: 1245,
      elecRate: 8,
      waterCharge: 200,
      prevDue: 500,
      paidAmount: 5000,
      paidDate: `${currentMonth}-03`,
      paymentMode: 'UPI',
      notes: 'Rest promised on 10th',
    });
    this.upsertBill({
      roomId: r2.id,
      month: currentMonth,
      baseRent: 4500,
      prevMeter: 825,
      currMeter: 860,
      elecRate: 8,
      waterCharge: 150,
      paidAmount: 4930,
      paidDate: `${currentMonth}-02`,
      paymentMode: 'Cash',
    });
    this.upsertBill({
      roomId: r3.id,
      month: currentMonth,
      baseRent: 11000,
      prevMeter: 2115,
      currMeter: 2180,
      elecRate: 8,
      waterCharge: 300,
      paidAmount: 0,
      paidDate: '',
      paymentMode: 'UPI',
    });

    this.save();
  }
}

export const store = new RentStore();
