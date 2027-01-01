# RentDiary — Offline Room Rent Manager (Phone App / PWA)

A mobile-first, **100% offline** room rent diary built as an installable Progressive Web App (PWA). No server, no login, and no cloud database required — all your rooms, renters, bills, and reports stay privately on your phone.

## What You Can Do

- **Rooms & Renters**: Create rooms with room number, type, floor, base rent, electricity rate per unit, water/maintenance charge, and meter reading. Add renter name, WhatsApp phone number, move-in date, deposit/advance, occupant count, and ID note. Keep history when a renter moves out.
- **Monthly Rent Diary**: Switch between months, search/filter by status (`Pending`, `Partial`, `Paid`, `Not Billed`, `Vacant`), and track total expected, collected, and pending rent.
- **Smart Bill Creation**: Auto-fills base rent, last electricity meter reading, and previous month's pending dues. Live-calculates units, electricity amount, total payable, and remaining balance.
- **One-Tap Auto-fill**: Generate draft bills for all occupied rooms in a single tap, then update each room's new meter reading.
- **Send on WhatsApp**: Preview and edit formatted **Rent Bill**, **Payment Reminder**, or **Paid Receipt** messages and send directly to the renter's WhatsApp (`wa.me`), copy to clipboard, or share via your phone's share sheet.
- **Monthly Reports**: View charge breakdown, collection by payment mode (Cash / UPI / Bank Transfer), room-by-room ledger table, and a 6-month collection trend chart.
  - Send the monthly summary report on WhatsApp
  - Download **CSV** (opens in Excel / Google Sheets)
  - **Print / Save PDF**
- **Offline Backup & Restore**: Export all data as a `.json` backup file and restore anytime. Includes a one-tap **Try Demo Rooms** option to explore the app right away.

## How to Run & Test Locally

From inside this folder (`/home/arya/Desktop/reant`), start a simple local web server:

```bash
python3 -m http.server 8080
```

Then open:
- On your computer: `http://localhost:8080`
- On your phone (same Wi-Fi): `http://<your-computer-ip>:8080`

## How to Install on Your Phone (True Offline App)

For offline Service Worker install support on a phone browser, serve this folder over **HTTPS** (free options: GitHub Pages, Netlify Drop, Cloudflare Pages, or Vercel — just upload this folder).

1. Open the HTTPS link on your phone:
   - **Android (Chrome)**: Tap the **Install** banner or menu (`⋮`) → **Add to Home screen / Install app**.
   - **iPhone (Safari)**: Tap **Share** → **Add to Home Screen**.
2. Open **RentDiary** from your home screen. After the first load, it runs offline without internet.
3. Creating rooms, bills, payments, and monthly reports works offline. Internet is only needed when you tap **Send on WhatsApp**.

> **Tip:** Your data is stored in your phone browser's local storage. Use **Settings → Export Backup** regularly to keep a safe copy before clearing browser data or switching phones.
