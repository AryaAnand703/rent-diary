<?php

namespace App\Http\Controllers;

use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SettingsController extends Controller
{
    public function index(): View
    {
        $owner = Auth::user();
        $renters = $owner->renters()->with('room')->whereNull('move_out_date')->orderBy('name')->get();
        $stats = [
            'rooms' => $owner->rooms()->count(),
            'renters' => $renters->count(),
            'bills' => $owner->bills()->count(),
            'aadhaar_files' => $owner->renters()->whereNotNull('aadhaar_front_path')->count()
                + $owner->renters()->whereNotNull('aadhaar_back_path')->count(),
        ];

        return view('settings.index', [
            'owner' => $owner,
            'renters' => $renters,
            'stats' => $stats,
            'prevMonth' => Carbon::now()->subMonth()->format('Y-m'),
            'prevMonthLabel' => Carbon::now()->subMonth()->format('F Y'),
        ]);
    }

    public function updateOwner(Request $request): RedirectResponse
    {
        $owner = Auth::user();
        $data = $request->validate([
            'property_name' => ['required', 'string', 'max:140'],
            'name' => ['required', 'string', 'max:120'],
            'owner_phone' => ['nullable', 'string', 'max:40'],
            'property_address' => ['nullable', 'string', 'max:1000'],
            'upi_id' => ['nullable', 'string', 'max:120'],
            'payment_note' => ['nullable', 'string', 'max:255'],
            'auto_email_report' => ['nullable', 'boolean'],
        ]);

        $owner->update([
            'property_name' => trim($data['property_name']),
            'name' => trim($data['name']),
            'owner_phone' => trim($data['owner_phone'] ?? ''),
            'property_address' => trim($data['property_address'] ?? ''),
            'upi_id' => trim($data['upi_id'] ?? ''),
            'payment_note' => trim($data['payment_note'] ?? ''),
            'auto_email_report' => $request->boolean('auto_email_report', $owner->auto_email_report),
        ]);

        return redirect()->route('settings.index')->with('status', 'Owner profile updated!');
    }

    public function toggleAutoEmail(Request $request): RedirectResponse
    {
        $owner = Auth::user();
        $owner->update(['auto_email_report' => $request->boolean('auto_email_report')]);

        return back()->with('status', $owner->auto_email_report ? 'Auto monthly email enabled.' : 'Auto monthly email paused.');
    }

    public function exportBackup(): StreamedResponse
    {
        $owner = Auth::user();
        $payload = [
            'app' => 'RentDiary Laravel',
            'exported_at' => now()->toIso8601String(),
            'owner' => $owner->only(['name', 'email', 'property_name', 'owner_phone', 'property_address', 'upi_id', 'payment_note', 'currency', 'country_code']),
            'rooms' => $owner->rooms()->get(),
            'renters' => $owner->renters()->get(),
            'bills' => $owner->bills()->get(),
        ];

        return response()->streamDownload(function () use ($payload) {
            echo json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        }, 'rentdiary-backup-'.now()->toDateString().'.json', ['Content-Type' => 'application/json']);
    }
}
