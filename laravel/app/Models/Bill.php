<?php

namespace App\Models;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'user_id',
    'room_id',
    'renter_id',
    'room_number_snapshot',
    'tenant_name_snapshot',
    'tenant_phone_snapshot',
    'month',
    'base_rent',
    'prev_meter',
    'curr_meter',
    'elec_rate',
    'elec_units',
    'elec_amount',
    'elec_amount_override',
    'water_charge',
    'other_label',
    'other_charge',
    'prev_due',
    'discount',
    'total',
    'paid_amount',
    'balance',
    'status',
    'paid_date',
    'payment_mode',
    'notes',
])]
class Bill extends Model
{
    protected function casts(): array
    {
        return [
            'base_rent' => 'decimal:2',
            'prev_meter' => 'decimal:2',
            'curr_meter' => 'decimal:2',
            'elec_rate' => 'decimal:2',
            'elec_units' => 'decimal:2',
            'elec_amount' => 'decimal:2',
            'elec_amount_override' => 'decimal:2',
            'water_charge' => 'decimal:2',
            'other_charge' => 'decimal:2',
            'prev_due' => 'decimal:2',
            'discount' => 'decimal:2',
            'total' => 'decimal:2',
            'paid_amount' => 'decimal:2',
            'balance' => 'decimal:2',
            'paid_date' => 'date',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    public function renter(): BelongsTo
    {
        return $this->belongsTo(Renter::class);
    }

    public function monthLabel(): string
    {
        return Carbon::createFromFormat('Y-m', $this->month)->format('F Y');
    }

    public function invoiceCode(): string
    {
        $cleanRoom = strtoupper(preg_replace('/[^a-zA-Z0-9]/', '', $this->room_number_snapshot) ?: 'RM');

        return 'RD-'.str_replace('-', '', $this->month).'-'.$cleanRoom;
    }

    public function recalculate(): self
    {
        $base = max(0.0, (float) $this->base_rent);
        $prev = max(0.0, (float) $this->prev_meter);
        $curr = $this->curr_meter !== null ? max(0.0, (float) $this->curr_meter) : null;
        $rate = max(0.0, (float) $this->elec_rate);

        $units = ($curr !== null && $curr >= $prev) ? round($curr - $prev, 2) : 0.0;
        $computedElec = round($units * $rate, 2);
        $elecAmount = $this->elec_amount_override !== null
            ? max(0.0, round((float) $this->elec_amount_override, 2))
            : $computedElec;

        $water = max(0.0, round((float) $this->water_charge, 2));
        $other = max(0.0, round((float) $this->other_charge, 2));
        $prevDue = max(0.0, round((float) $this->prev_due, 2));
        $discount = max(0.0, round((float) $this->discount, 2));

        $subtotal = $base + $elecAmount + $water + $other + $prevDue;
        $total = max(0.0, round($subtotal - $discount, 2));
        $paid = max(0.0, round((float) $this->paid_amount, 2));
        $balance = max(0.0, round($total - $paid, 2));

        $status = 'pending';
        if ($total == 0.0 || $balance == 0.0) {
            $status = 'paid';
        } elseif ($paid > 0.0) {
            $status = 'partial';
        }

        $this->elec_units = $units;
        $this->elec_amount = $elecAmount;
        $this->total = $total;
        $this->balance = $balance;
        $this->status = $status;

        return $this;
    }

    public function buildWhatsAppMessage(User $owner, string $mode = 'bill'): string
    {
        $property = $owner->property_name ?: 'My Rent Diary';
        $monthLabel = $this->monthLabel();
        $lines = [];

        if ($mode === 'receipt') {
            $lines[] = "*{$property}*";
            $lines[] = "*Rent Payment Receipt — {$monthLabel}*";
            $lines[] = '------------------------';
            $lines[] = "Room: *{$this->room_number_snapshot}*";
            $lines[] = "Name: {$this->tenant_name_snapshot}";
            $lines[] = 'Total Bill: '.$owner->formatMoney($this->total);
            $lines[] = 'Paid Amount: *'.$owner->formatMoney($this->paid_amount).'*';
            if ($this->paid_date) {
                $lines[] = 'Paid Date: '.$this->paid_date->format('d M Y');
            }
            if ($this->payment_mode) {
                $lines[] = "Mode: {$this->payment_mode}";
            }
            $lines[] = (float) $this->balance == 0.0
                ? 'Balance Due: '.$owner->formatMoney(0).' (Paid in Full)'
                : 'Remaining Balance: *'.$owner->formatMoney($this->balance).'*';
            $lines[] = '------------------------';
            $lines[] = 'Thank you for your payment!';
        } elseif ($mode === 'reminder') {
            $lines[] = "Hello {$this->tenant_name_snapshot},";
            $lines[] = "Gentle reminder for *{$monthLabel}* rent for *Room {$this->room_number_snapshot}* ({$property}).";
            $lines[] = '';
            $lines[] = 'Total Bill: '.$owner->formatMoney($this->total);
            if ((float) $this->paid_amount > 0) {
                $lines[] = 'Paid So Far: '.$owner->formatMoney($this->paid_amount);
            }
            $lines[] = '*Pending Balance: '.$owner->formatMoney($this->balance).'*';
            if ($owner->upi_id) {
                $lines[] = '';
                $lines[] = "UPI ID: {$owner->upi_id}";
            }
            if ($owner->payment_note) {
                $lines[] = $owner->payment_note;
            }
            $lines[] = '';
            $lines[] = 'Please share confirmation once paid. Thank you!';
        } else {
            $lines[] = "*{$property}*";
            $lines[] = "*Rent Bill — {$monthLabel}*";
            $lines[] = '------------------------';
            $lines[] = "Room: *{$this->room_number_snapshot}*";
            $lines[] = "Name: {$this->tenant_name_snapshot}";
            $lines[] = '';
            $lines[] = 'Room Rent: '.$owner->formatMoney($this->base_rent);
            if ((float) $this->elec_amount > 0 || (float) $this->elec_units > 0) {
                $lines[] = "Electricity ({$this->elec_units} units): ".$owner->formatMoney($this->elec_amount);
            }
            if ((float) $this->water_charge > 0) {
                $lines[] = 'Water / Maint.: '.$owner->formatMoney($this->water_charge);
            }
            if ((float) $this->other_charge > 0) {
                $label = $this->other_label ?: 'Other Charges';
                $lines[] = "{$label}: ".$owner->formatMoney($this->other_charge);
            }
            if ((float) $this->prev_due > 0) {
                $lines[] = 'Previous Due: '.$owner->formatMoney($this->prev_due);
            }
            if ((float) $this->discount > 0) {
                $lines[] = 'Discount: -'.$owner->formatMoney($this->discount);
            }
            $lines[] = '------------------------';
            $lines[] = '*Total Payable: '.$owner->formatMoney($this->total).'*';
            if ((float) $this->paid_amount > 0) {
                $lines[] = 'Paid: '.$owner->formatMoney($this->paid_amount);
                $lines[] = '*Balance Due: '.$owner->formatMoney($this->balance).'*';
            }
            if ($this->notes) {
                $lines[] = "Note: {$this->notes}";
            }
            if ((float) $this->balance > 0 && $owner->upi_id) {
                $lines[] = '';
                $lines[] = "Pay via UPI: {$owner->upi_id}";
            }
            if ((float) $this->balance > 0 && $owner->payment_note) {
                $lines[] = $owner->payment_note;
            }
            $lines[] = '';
            $lines[] = 'Thank you!'.($owner->name ? " — {$owner->name}" : '');
        }

        return implode("\n", $lines);
    }
}
