<?php

namespace App\Services;

use App\Models\User;
use Carbon\Carbon;

class ReportService
{
    public function build(User $owner, string $month): array
    {
        $rooms = $owner->rooms()->with('activeRenter')->get()->sortBy(
            fn ($r) => $r->number,
            SORT_NATURAL | SORT_FLAG_CASE
        )->values();

        $monthBills = $owner->bills()->where('month', $month)->get();
        $billsByRoom = $monthBills->keyBy('room_id');

        $totalExpected = 0.0;
        $totalCollected = 0.0;
        $totalPending = 0.0;
        $totalRent = 0.0;
        $totalElec = 0.0;
        $totalElecUnits = 0.0;
        $totalWater = 0.0;
        $totalOther = 0.0;
        $totalPrevDue = 0.0;
        $totalDiscount = 0.0;

        $byMode = [
            'Cash' => 0.0,
            'UPI' => 0.0,
            'Bank Transfer' => 0.0,
            'Other' => 0.0,
        ];

        $counts = [
            'total_rooms' => $rooms->count(),
            'occupied' => 0,
            'vacant' => 0,
            'billed' => 0,
            'unbilled' => 0,
            'paid' => 0,
            'partial' => 0,
            'pending' => 0,
        ];

        $rows = [];
        $seenBillIds = [];

        foreach ($rooms as $room) {
            $isOccupied = $room->activeRenter !== null;
            if ($isOccupied) {
                $counts['occupied']++;
            } else {
                $counts['vacant']++;
            }

            $bill = $billsByRoom->get($room->id);
            if ($bill) {
                $seenBillIds[$bill->id] = true;
                $counts['billed']++;
                $counts[$bill->status] = ($counts[$bill->status] ?? 0) + 1;

                $totalExpected += (float) $bill->total;
                $totalCollected += min((float) $bill->paid_amount, (float) $bill->total);
                $totalPending += (float) $bill->balance;
                $totalRent += (float) $bill->base_rent;
                $totalElec += (float) $bill->elec_amount;
                $totalElecUnits += (float) $bill->elec_units;
                $totalWater += (float) $bill->water_charge;
                $totalOther += (float) $bill->other_charge;
                $totalPrevDue += (float) $bill->prev_due;
                $totalDiscount += (float) $bill->discount;

                if ((float) $bill->paid_amount > 0) {
                    $modeKey = array_key_exists($bill->payment_mode, $byMode) ? $bill->payment_mode : 'Other';
                    $byMode[$modeKey] += (float) $bill->paid_amount;
                }

                $rows[] = [
                    'room' => $room,
                    'room_number' => $room->number,
                    'tenant_name' => $bill->tenant_name_snapshot ?: ($room->activeRenter?->name ?? 'Tenant'),
                    'tenant_phone' => $room->activeRenter?->phone ?? $bill->tenant_phone_snapshot,
                    'is_occupied' => $isOccupied,
                    'bill' => $bill,
                    'status' => $bill->status,
                    'base_rent' => (float) $bill->base_rent,
                    'elec_amount' => (float) $bill->elec_amount,
                    'elec_units' => (float) $bill->elec_units,
                    'water_other' => (float) $bill->water_charge + (float) $bill->other_charge,
                    'prev_due' => (float) $bill->prev_due,
                    'total' => (float) $bill->total,
                    'paid' => (float) $bill->paid_amount,
                    'balance' => (float) $bill->balance,
                ];
            } else {
                if ($isOccupied) {
                    $counts['unbilled']++;
                }
                $rows[] = [
                    'room' => $room,
                    'room_number' => $room->number,
                    'tenant_name' => $room->activeRenter?->name ?? 'Vacant',
                    'tenant_phone' => $room->activeRenter?->phone ?? '',
                    'is_occupied' => $isOccupied,
                    'bill' => null,
                    'status' => $isOccupied ? 'unbilled' : 'vacant',
                    'base_rent' => (float) $room->base_rent,
                    'elec_amount' => 0.0,
                    'elec_units' => 0.0,
                    'water_other' => 0.0,
                    'prev_due' => 0.0,
                    'total' => 0.0,
                    'paid' => 0.0,
                    'balance' => 0.0,
                ];
            }
        }

        foreach ($monthBills as $bill) {
            if (isset($seenBillIds[$bill->id])) {
                continue;
            }
            $counts['billed']++;
            $counts[$bill->status] = ($counts[$bill->status] ?? 0) + 1;
            $totalExpected += (float) $bill->total;
            $totalCollected += min((float) $bill->paid_amount, (float) $bill->total);
            $totalPending += (float) $bill->balance;
            $rows[] = [
                'room' => null,
                'room_number' => $bill->room_number_snapshot,
                'tenant_name' => $bill->tenant_name_snapshot,
                'tenant_phone' => $bill->tenant_phone_snapshot,
                'is_occupied' => false,
                'bill' => $bill,
                'status' => $bill->status,
                'base_rent' => (float) $bill->base_rent,
                'elec_amount' => (float) $bill->elec_amount,
                'elec_units' => (float) $bill->elec_units,
                'water_other' => (float) $bill->water_charge + (float) $bill->other_charge,
                'prev_due' => (float) $bill->prev_due,
                'total' => (float) $bill->total,
                'paid' => (float) $bill->paid_amount,
                'balance' => (float) $bill->balance,
            ];
        }

        $pct = $totalExpected > 0 ? (int) round(($totalCollected / $totalExpected) * 100) : 0;

        return [
            'month' => $month,
            'month_label' => Carbon::createFromFormat('Y-m', $month)->format('F Y'),
            'total_expected' => round($totalExpected, 2),
            'total_collected' => round($totalCollected, 2),
            'total_pending' => round($totalPending, 2),
            'collection_pct' => $pct,
            'total_rent' => round($totalRent, 2),
            'total_elec' => round($totalElec, 2),
            'total_elec_units' => round($totalElecUnits, 2),
            'total_water' => round($totalWater, 2),
            'total_other' => round($totalOther, 2),
            'total_prev_due' => round($totalPrevDue, 2),
            'total_discount' => round($totalDiscount, 2),
            'by_mode' => $byMode,
            'counts' => $counts,
            'rows' => $rows,
        ];
    }

    public function trend(User $owner, string $endMonth, int $count = 6): array
    {
        $end = Carbon::createFromFormat('Y-m', $endMonth)->startOfMonth();
        $out = [];
        for ($i = $count - 1; $i >= 0; $i--) {
            $d = $end->copy()->subMonths($i);
            $key = $d->format('Y-m');
            $rep = $this->build($owner, $key);
            $out[] = [
                'month' => $key,
                'label' => $d->format('M'),
                'expected' => $rep['total_expected'],
                'collected' => $rep['total_collected'],
            ];
        }

        return $out;
    }

    public function whatsappSummary(User $owner, array $report): string
    {
        $lines = [
            "*{$owner->property_name} — Monthly Report*",
            "Month: *{$report['month_label']}*",
            '------------------------',
            'Expected: '.$owner->formatMoney($report['total_expected']),
            'Collected: *'.$owner->formatMoney($report['total_collected'])."* ({$report['collection_pct']}%)",
            'Pending: *'.$owner->formatMoney($report['total_pending']).'*',
            "Rooms: {$report['counts']['occupied']} Occupied / {$report['counts']['vacant']} Vacant",
            "Bills: {$report['counts']['paid']} Paid, {$report['counts']['partial']} Partial, {$report['counts']['pending']} Pending",
            '------------------------',
        ];

        foreach ($report['rows'] as $row) {
            if ($row['bill']) {
                $status = strtoupper($row['status']);
                $due = $row['balance'] > 0 ? ' | Due '.$owner->formatMoney($row['balance']) : '';
                $lines[] = "Room {$row['room_number']} ({$row['tenant_name']}): ".$owner->formatMoney($row['total'])." [{$status}]{$due}";
            } elseif ($row['is_occupied']) {
                $lines[] = "Room {$row['room_number']} ({$row['tenant_name']}): Not billed yet";
            } else {
                $lines[] = "Room {$row['room_number']}: Vacant";
            }
        }

        return implode("\n", $lines);
    }
}
