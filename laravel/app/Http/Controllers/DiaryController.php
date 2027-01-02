<?php

namespace App\Http\Controllers;

use App\Models\Bill;
use App\Models\Room;
use App\Services\ReportService;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\View\View;

class DiaryController extends Controller
{
    public function index(Request $request, ReportService $reports): View
    {
        $owner = Auth::user();
        $month = (string) $request->query('month', Carbon::now()->format('Y-m'));
        if (! preg_match('/^\d{4}-\d{2}$/', $month)) {
            $month = Carbon::now()->format('Y-m');
        }
        $filter = (string) $request->query('filter', 'all');
        $search = trim((string) $request->query('q', ''));

        $report = $reports->build($owner, $month);
        $rows = array_values(array_filter($report['rows'], function ($row) use ($filter, $search) {
            if ($filter !== 'all' && $row['status'] !== $filter) {
                return false;
            }
            if ($search !== '') {
                $needle = strtolower($search);
                $hay = strtolower($row['room_number'].' '.$row['tenant_name'].' '.$row['tenant_phone']);

                return str_contains($hay, $needle);
            }

            return true;
        }));

        $monthDate = Carbon::createFromFormat('Y-m', $month)->startOfMonth();
        $rooms = $owner->rooms()->with('activeRenter')->orderBy('number')->get();

        return view('diary.index', [
            'owner' => $owner,
            'month' => $month,
            'prevMonth' => $monthDate->copy()->subMonth()->format('Y-m'),
            'nextMonth' => $monthDate->copy()->addMonth()->format('Y-m'),
            'currentMonth' => Carbon::now()->format('Y-m'),
            'filter' => $filter,
            'search' => $search,
            'report' => $report,
            'rows' => $rows,
            'rooms' => $rooms,
        ]);
    }

    public function createBill(Request $request): View
    {
        $owner = Auth::user();
        $rooms = $owner->rooms()->with('activeRenter')->orderBy('number')->get();
        $month = (string) $request->query('month', Carbon::now()->format('Y-m'));
        if (! preg_match('/^\d{4}-\d{2}$/', $month)) {
            $month = Carbon::now()->format('Y-m');
        }

        $roomId = $request->query('room_id');
        $selectedRoom = $roomId ? $rooms->firstWhere('id', (int) $roomId) : ($rooms->first(fn ($r) => $r->activeRenter !== null) ?? $rooms->first());
        $existingBill = null;
        $carry = ['prev_meter' => 0, 'prev_due' => 0];

        if ($selectedRoom) {
            $existingBill = $owner->bills()->where('room_id', $selectedRoom->id)->where('month', $month)->first();
            $carry = $selectedRoom->carryForwardForMonth($month);
        }

        return view('bills.form', [
            'owner' => $owner,
            'rooms' => $rooms,
            'selectedRoom' => $selectedRoom,
            'bill' => $existingBill,
            'month' => $month,
            'carry' => $carry,
        ]);
    }

    public function editBill(Bill $bill): View
    {
        $owner = Auth::user();
        abort_unless($bill->user_id === $owner->id, 403);
        $rooms = $owner->rooms()->with('activeRenter')->orderBy('number')->get();

        return view('bills.form', [
            'owner' => $owner,
            'rooms' => $rooms,
            'selectedRoom' => $bill->room,
            'bill' => $bill,
            'month' => $bill->month,
            'carry' => ['prev_meter' => (float) $bill->prev_meter, 'prev_due' => (float) $bill->prev_due],
        ]);
    }

    public function saveBill(Request $request): RedirectResponse
    {
        $owner = Auth::user();
        $data = $request->validate([
            'bill_id' => ['nullable', 'integer'],
            'room_id' => ['required', 'integer'],
            'month' => ['required', 'regex:/^\d{4}-\d{2}$/'],
            'tenant_name_snapshot' => ['nullable', 'string', 'max:120'],
            'base_rent' => ['required', 'numeric', 'min:0'],
            'prev_meter' => ['nullable', 'numeric', 'min:0'],
            'curr_meter' => ['nullable', 'numeric', 'min:0'],
            'elec_rate' => ['nullable', 'numeric', 'min:0'],
            'elec_amount_override' => ['nullable', 'numeric', 'min:0'],
            'water_charge' => ['nullable', 'numeric', 'min:0'],
            'other_label' => ['nullable', 'string', 'max:120'],
            'other_charge' => ['nullable', 'numeric', 'min:0'],
            'prev_due' => ['nullable', 'numeric', 'min:0'],
            'discount' => ['nullable', 'numeric', 'min:0'],
            'paid_amount' => ['nullable', 'numeric', 'min:0'],
            'paid_date' => ['nullable', 'date'],
            'payment_mode' => ['nullable', 'string', 'max:40'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $room = $owner->rooms()->with('activeRenter')->findOrFail($data['room_id']);
        $bill = ! empty($data['bill_id'])
            ? $owner->bills()->findOrFail($data['bill_id'])
            : ($owner->bills()->where('room_id', $room->id)->where('month', $data['month'])->first() ?? new Bill());

        $bill->fill([
            'user_id' => $owner->id,
            'room_id' => $room->id,
            'renter_id' => $room->activeRenter?->id,
            'room_number_snapshot' => $room->number,
            'tenant_name_snapshot' => trim($data['tenant_name_snapshot'] ?? '') ?: ($room->activeRenter?->name ?? 'Tenant'),
            'tenant_phone_snapshot' => $room->activeRenter?->phone ?? '',
            'month' => $data['month'],
            'base_rent' => $data['base_rent'],
            'prev_meter' => $data['prev_meter'] ?? 0,
            'curr_meter' => $data['curr_meter'] ?? null,
            'elec_rate' => $data['elec_rate'] ?? $room->elec_rate,
            'elec_amount_override' => $data['elec_amount_override'] ?? null,
            'water_charge' => $data['water_charge'] ?? 0,
            'other_label' => trim($data['other_label'] ?? ''),
            'other_charge' => $data['other_charge'] ?? 0,
            'prev_due' => $data['prev_due'] ?? 0,
            'discount' => $data['discount'] ?? 0,
            'paid_amount' => $data['paid_amount'] ?? 0,
            'paid_date' => $data['paid_date'] ?? null,
            'payment_mode' => $data['payment_mode'] ?? 'Cash',
            'notes' => trim($data['notes'] ?? ''),
        ]);
        $bill->recalculate()->save();

        if ($bill->curr_meter !== null && (float) $bill->curr_meter >= (float) $room->last_meter_reading) {
            $room->update(['last_meter_reading' => $bill->curr_meter]);
        }

        $after = $request->input('after', 'diary');
        if ($after === 'pdf') {
            return redirect()->route('bills.whatsapp', $bill);
        }

        return redirect()->route('diary.index', ['month' => $bill->month])->with('status', "Bill saved for Room {$room->number}.");
    }

    public function autofill(Request $request): RedirectResponse
    {
        $owner = Auth::user();
        $month = (string) $request->input('month', Carbon::now()->format('Y-m'));
        $rooms = $owner->rooms()->with('activeRenter')->get()->filter(fn (Room $r) => $r->activeRenter !== null);
        $created = 0;

        foreach ($rooms as $room) {
            if ($owner->bills()->where('room_id', $room->id)->where('month', $month)->exists()) {
                continue;
            }
            $carry = $room->carryForwardForMonth($month);
            $bill = new Bill([
                'user_id' => $owner->id,
                'room_id' => $room->id,
                'renter_id' => $room->activeRenter->id,
                'room_number_snapshot' => $room->number,
                'tenant_name_snapshot' => $room->activeRenter->name,
                'tenant_phone_snapshot' => $room->activeRenter->phone,
                'month' => $month,
                'base_rent' => $room->base_rent,
                'prev_meter' => $carry['prev_meter'],
                'curr_meter' => null,
                'elec_rate' => $room->elec_rate,
                'water_charge' => $room->water_charge,
                'prev_due' => $carry['prev_due'],
                'paid_amount' => 0,
                'payment_mode' => 'Cash',
            ]);
            $bill->recalculate()->save();
            $created++;
        }

        return redirect()
            ->route('diary.index', ['month' => $month])
            ->with('status', $created > 0 ? "Created {$created} draft bill(s) for this month." : 'All occupied rooms already have bills.');
    }

    public function recordPayment(Request $request, Bill $bill): RedirectResponse
    {
        $owner = Auth::user();
        abort_unless($bill->user_id === $owner->id, 403);
        $data = $request->validate([
            'paid_amount' => ['required', 'numeric', 'min:0'],
            'payment_mode' => ['nullable', 'string', 'max:40'],
            'paid_date' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $bill->paid_amount = $data['paid_amount'];
        $bill->payment_mode = $data['payment_mode'] ?? $bill->payment_mode;
        $bill->paid_date = $data['paid_date'] ?? now()->toDateString();
        if (isset($data['notes'])) {
            $bill->notes = trim($data['notes']);
        }
        $bill->recalculate()->save();

        return redirect()->route('diary.index', ['month' => $bill->month])->with('status', "Payment updated for Room {$bill->room_number_snapshot}.");
    }

    public function destroyBill(Bill $bill): RedirectResponse
    {
        $owner = Auth::user();
        abort_unless($bill->user_id === $owner->id, 403);
        $month = $bill->month;
        $bill->delete();

        return redirect()->route('diary.index', ['month' => $month])->with('status', 'Bill deleted.');
    }

    public function whatsapp(Request $request, Bill $bill): View
    {
        $owner = Auth::user();
        abort_unless($bill->user_id === $owner->id, 403);
        $bill->load('room.activeRenter');
        $mode = (string) $request->query('mode', (float) $bill->balance == 0.0 ? 'receipt' : 'bill');
        if (! in_array($mode, ['bill', 'reminder', 'receipt'], true)) {
            $mode = 'bill';
        }
        $phone = $bill->room?->activeRenter?->phone ?: $bill->tenant_phone_snapshot;
        $waDigits = $owner->formatWhatsAppPhone($phone);
        $caption = $bill->buildWhatsAppMessage($owner, $mode);
        $waUrl = $waDigits !== ''
            ? "https://wa.me/{$waDigits}?text=".rawurlencode($caption)
            : 'https://wa.me/?text='.rawurlencode($caption);

        return view('bills.whatsapp', [
            'owner' => $owner,
            'bill' => $bill,
            'mode' => $mode,
            'phone' => $phone,
            'caption' => $caption,
            'waUrl' => $waUrl,
        ]);
    }

    public function downloadPdf(Bill $bill): Response
    {
        $owner = Auth::user();
        abort_unless($bill->user_id === $owner->id, 403);
        $bill->load('room.activeRenter');
        $pdf = Pdf::loadView('pdf.bill', [
            'owner' => $owner,
            'bill' => $bill,
        ])->setPaper('a4', 'portrait');

        $roomClean = preg_replace('/[^a-zA-Z0-9_-]/', '', $bill->room_number_snapshot) ?: 'Room';

        return $pdf->download("RentBill_Room{$roomClean}_{$bill->month}.pdf");
    }
}
