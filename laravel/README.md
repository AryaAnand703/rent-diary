# RentDiary — PHP & Laravel Edition

Full-stack PHP **Laravel 13** + **SQLite / MySQL** + **DomPDF** version of **RentDiary** (your existing offline PWA and Android APK remain untouched in the parent folder).

## Features
- **Gmail Authentication**: Register / Log In / Log Out with `@gmail.com`, Bcrypt password hashing, **Remember Me**, and **Forgot Password** via 4-digit Recovery PIN.
- **Rooms Management**: Full CRUD with monthly rent, electricity rate, water/maintenance charge, and meter reading.
- **Renters Directory & Full Profile**: Dedicated **Renters** section showing name, address, phone, **Call**, **WhatsApp**, billing history, move-out history, and private **Aadhaar Front & Back** upload (stored on `storage/app/private/aadhaar`, accessible only to the owning account).
- **Monthly Bills & PDFs**: Smart meter calculation, carry-forward of previous pending dues & readings, one-tap **Auto-fill Month**, payment tracking, formatted **WhatsApp PDF Preview**, and real server-side A4 **DomPDF** downloads (with `₹` support).
- **Monthly Reports**: KPI summary, room-by-room ledger, 6-month trend chart, **PDF**, **CSV**, **Print**, **WhatsApp Report**, and **Email PDF**.
- **Automated Monthly Report Email**: Artisan command `rentdiary:send-monthly-reports` scheduled automatically on the **1st of every month at 09:00** via Laravel Scheduler, attaching the real PDF report.
- **Settings & About**: Owner & Property Profile (view & edit), quick **All Renter Contacts**, auto-email toggle, JSON backup export, and app stats.

## Run Locally
```bash
cd /home/arya/Desktop/reant/laravel
php artisan migrate
php artisan serve --port=8000
```
Open **http://localhost:8000** in your browser.

## Enable Automatic Gmail Sending (Optional)
Update `.env` with your Gmail **App Password** (https://myaccount.google.com/apppasswords):
```env
MAIL_MAILER=smtp
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USERNAME=yourname@gmail.com
MAIL_PASSWORD=your-16-char-app-password
MAIL_FROM_ADDRESS=yourname@gmail.com
MAIL_FROM_NAME="RentDiary"
```
Run the scheduler (or add to server crontab):
```bash
php artisan schedule:work
# Or test sending immediately:
php artisan rentdiary:send-monthly-reports --month=2026-12
```
