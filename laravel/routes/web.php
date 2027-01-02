<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\DiaryController;
use App\Http\Controllers\RenterController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\RoomController;
use App\Http\Controllers\SettingsController;
use Illuminate\Support\Facades\Route;

// Guest Auth routes (Gmail Login / Register / Forgot Password via 4-digit PIN)
Route::middleware('guest')->group(function () {
    Route::get('/login', [AuthController::class, 'showLogin'])->name('login');
    Route::post('/login', [AuthController::class, 'login'])->name('login.post');
    Route::get('/register', [AuthController::class, 'showRegister'])->name('register');
    Route::post('/register', [AuthController::class, 'register'])->name('register.post');
    Route::get('/forgot-password', [AuthController::class, 'showForgot'])->name('password.forgot');
    Route::post('/forgot-password', [AuthController::class, 'resetWithPin'])->name('password.reset.pin');
});

// Authenticated RentDiary App routes
Route::middleware('auth')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

    // Diary & Bills
    Route::get('/', [DiaryController::class, 'index'])->name('diary.index');
    Route::get('/bills/create', [DiaryController::class, 'createBill'])->name('bills.create');
    Route::get('/bills/{bill}/edit', [DiaryController::class, 'editBill'])->name('bills.edit');
    Route::post('/bills', [DiaryController::class, 'saveBill'])->name('bills.save');
    Route::post('/bills/autofill', [DiaryController::class, 'autofill'])->name('bills.autofill');
    Route::post('/bills/{bill}/payment', [DiaryController::class, 'recordPayment'])->name('bills.payment');
    Route::delete('/bills/{bill}', [DiaryController::class, 'destroyBill'])->name('bills.destroy');
    Route::get('/bills/{bill}/whatsapp', [DiaryController::class, 'whatsapp'])->name('bills.whatsapp');
    Route::get('/bills/{bill}/pdf', [DiaryController::class, 'downloadPdf'])->name('bills.pdf');

    // Rooms
    Route::get('/rooms', [RoomController::class, 'index'])->name('rooms.index');
    Route::post('/rooms', [RoomController::class, 'store'])->name('rooms.store');
    Route::put('/rooms/{room}', [RoomController::class, 'update'])->name('rooms.update');
    Route::delete('/rooms/{room}', [RoomController::class, 'destroy'])->name('rooms.destroy');

    // Renters Directory & Private Aadhaar Documents
    Route::get('/renters', [RenterController::class, 'index'])->name('renters.index');
    Route::get('/renters/{renter}', [RenterController::class, 'show'])->name('renters.show');
    Route::get('/rooms/{room}/renter', [RenterController::class, 'editForRoom'])->name('rooms.renter.edit');
    Route::post('/rooms/{room}/renter', [RenterController::class, 'saveForRoom'])->name('rooms.renter.save');
    Route::post('/rooms/{room}/move-out', [RenterController::class, 'moveOut'])->name('rooms.moveout');
    Route::get('/renters/{renter}/aadhaar/{side}', [RenterController::class, 'aadhaar'])->name('renters.aadhaar');

    // Monthly Reports
    Route::get('/reports', [ReportController::class, 'index'])->name('reports.index');
    Route::get('/reports/whatsapp', [ReportController::class, 'whatsapp'])->name('reports.whatsapp');
    Route::get('/reports/pdf', [ReportController::class, 'downloadPdf'])->name('reports.pdf');
    Route::get('/reports/csv', [ReportController::class, 'downloadCsv'])->name('reports.csv');
    Route::post('/reports/email', [ReportController::class, 'sendEmail'])->name('reports.email');

    // Settings, Owner About Profile & Backup
    Route::get('/settings', [SettingsController::class, 'index'])->name('settings.index');
    Route::put('/settings/owner', [SettingsController::class, 'updateOwner'])->name('settings.owner.update');
    Route::post('/settings/auto-email', [SettingsController::class, 'toggleAutoEmail'])->name('settings.auto-email');
    Route::get('/settings/backup', [SettingsController::class, 'exportBackup'])->name('settings.backup');
});
