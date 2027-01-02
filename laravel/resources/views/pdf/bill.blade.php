<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <style>
        body { font-family: "DejaVu Sans", sans-serif; color: #10231f; font-size: 12px; margin: 0; padding: 20px; }
        .top-bar { height: 6px; background: #0f766e; margin-bottom: 18px; }
        table.header { width: 100%; border-bottom: 2px solid #0f766e; padding-bottom: 10px; margin-bottom: 16px; }
        .brand { font-size: 20px; font-weight: bold; color: #0f766e; }
        .muted { color: #4f6660; font-size: 10.5px; }
        .right { text-align: right; }
        .doc-type { font-size: 14px; font-weight: bold; letter-spacing: 1px; }
        .box { background: #eff6f4; border: 1px solid #d4e1dc; border-radius: 6px; padding: 10px; }
        table.items { width: 100%; border-collapse: collapse; margin: 16px 0; }
        table.items th { background: #0f766e; color: #fff; text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; }
        table.items td { padding: 9px 10px; border-bottom: 1px solid #dde6e3; }
        .num { text-align: right; }
        .stamp { display: inline-block; border: 2px solid; padding: 4px 12px; font-weight: bold; font-size: 11px; border-radius: 4px; }
        .paid { color: #15803d; border-color: #15803d; background: #dcfce7; }
        .partial { color: #b45309; border-color: #b45309; background: #fef3c7; }
        .pending { color: #b91c1c; border-color: #b91c1c; background: #fee2e2; }
        .totals { background: #f5f9f8; border: 1px solid #d4e1dc; padding: 10px; border-radius: 6px; width: 220px; margin-left: auto; }
        .totals table { width: 100%; border-collapse: collapse; }
        .totals td { padding: 3px 0; }
        .bal-row td { border-top: 1.5px solid #b9cbc5; padding-top: 6px; font-weight: bold; font-size: 13px; }
        .footer { border-top: 1px dashed #cbd5d1; margin-top: 40px; padding-top: 12px; width: 100%; }
    </style>
</head>
<body>
    <div class="top-bar"></div>
    <table class="header">
        <tr>
            <td>
                <div class="brand">{{ $owner->property_name }}</div>
                @if ($owner->name || $owner->owner_phone)
                    <div class="muted">
                        @if ($owner->name) Owner: {{ $owner->name }} @endif
                        @if ($owner->name && $owner->owner_phone) &bull; @endif
                        @if ($owner->owner_phone) Ph: {{ $owner->owner_phone }} @endif
                    </div>
                @endif
                @if ($owner->property_address)
                    <div class="muted">{{ $owner->property_address }}</div>
                @endif
            </td>
            <td class="right">
                <div class="doc-type">{{ (float)$bill->balance == 0.0 ? 'PAYMENT RECEIPT' : 'RENT BILL' }}</div>
                <div class="muted">Bill No: <strong>{{ $bill->invoiceCode() }}</strong></div>
                <div class="muted">Date: {{ now()->format('d M Y') }}</div>
            </td>
        </tr>
    </table>

    <table style="width:100%; margin-bottom:14px;">
        <tr>
            <td style="width:58%; vertical-align:top;">
                <div class="muted" style="font-weight:bold; text-transform:uppercase;">Billed To</div>
                <div style="font-size:15px; font-weight:bold;">{{ $bill->tenant_name_snapshot }}</div>
                @if ($bill->room?->activeRenter?->phone || $bill->tenant_phone_snapshot)
                    <div class="muted">Phone: {{ $bill->room?->activeRenter?->phone ?: $bill->tenant_phone_snapshot }}</div>
                @endif
                @if ($bill->room?->activeRenter?->address)
                    <div class="muted">{{ $bill->room->activeRenter->address }}</div>
                @endif
            </td>
            <td style="width:42%; vertical-align:top;">
                <div class="box">
                    <div class="muted" style="font-weight:bold; text-transform:uppercase;">Room Details</div>
                    <div style="font-size:14px; font-weight:bold; color:#0f766e;">Room {{ $bill->room_number_snapshot }}</div>
                    @if ($bill->room)
                        <div class="muted">{{ $bill->room->type }} {{ $bill->room->floor ? '• '.$bill->room->floor : '' }}</div>
                    @endif
                    <div class="muted">Month: <strong>{{ $bill->monthLabel() }}</strong></div>
                </div>
            </td>
        </tr>
    </table>

    <table class="items">
        <thead>
            <tr>
                <th>Description</th>
                <th class="num">Amount</th>
            </tr>
        </thead>
        <tbody>
            <tr>
                <td><strong>Monthly Room Rent</strong><br><span class="muted">Room {{ $bill->room_number_snapshot }} &bull; {{ $bill->monthLabel() }}</span></td>
                <td class="num">{{ $owner->formatMoney($bill->base_rent) }}</td>
            </tr>
            @if ((float)$bill->elec_amount > 0 || (float)$bill->elec_units > 0)
                <tr>
                    <td>
                        <strong>Electricity Charges</strong><br>
                        <span class="muted">Meter: {{ $bill->prev_meter }} → {{ $bill->curr_meter ?? '-' }} ({{ $bill->elec_units }} units × {{ $owner->currency }}{{ $bill->elec_rate }}/unit)</span>
                    </td>
                    <td class="num">{{ $owner->formatMoney($bill->elec_amount) }}</td>
                </tr>
            @endif
            @if ((float)$bill->water_charge > 0)
                <tr><td><strong>Water / Maintenance</strong></td><td class="num">{{ $owner->formatMoney($bill->water_charge) }}</td></tr>
            @endif
            @if ((float)$bill->other_charge > 0)
                <tr><td><strong>{{ $bill->other_label ?: 'Other Charges' }}</strong></td><td class="num">{{ $owner->formatMoney($bill->other_charge) }}</td></tr>
            @endif
            @if ((float)$bill->prev_due > 0)
                <tr><td><strong>Previous Pending Due</strong></td><td class="num">{{ $owner->formatMoney($bill->prev_due) }}</td></tr>
            @endif
            @if ((float)$bill->discount > 0)
                <tr style="color:#15803d;"><td><strong>Discount</strong></td><td class="num">-{{ $owner->formatMoney($bill->discount) }}</td></tr>
            @endif
        </tbody>
    </table>

    <table style="width:100%;">
        <tr>
            <td style="vertical-align:top;">
                <span class="stamp {{ $bill->status }}">{{ strtoupper($bill->status) }}</span>
                @if ((float)$bill->balance > 0 && $owner->upi_id)
                    <div style="margin-top:10px; background:#eef8f5; border:1px solid #b6ddd2; padding:6px 10px; border-radius:4px; color:#0f524c; display:inline-block;">
                        <strong>Pay via UPI:</strong> {{ $owner->upi_id }}
                    </div>
                @endif
                @if ((float)$bill->balance > 0 && $owner->payment_note)
                    <div class="muted" style="margin-top:6px;">{{ $owner->payment_note }}</div>
                @endif
                @if ($bill->notes)
                    <div class="muted" style="margin-top:6px;"><strong>Note:</strong> {{ $bill->notes }}</div>
                @endif
            </td>
            <td style="width:240px; vertical-align:top;">
                <div class="totals">
                    <table>
                        <tr><td><strong>Total Payable</strong></td><td class="num"><strong>{{ $owner->formatMoney($bill->total) }}</strong></td></tr>
                        <tr><td class="muted">Paid {{ $bill->paid_date ? '('.$bill->paid_date->format('d M Y').')' : '' }}</td><td class="num">{{ $owner->formatMoney($bill->paid_amount) }}</td></tr>
                        @if ((float)$bill->paid_amount > 0 && $bill->payment_mode)
                            <tr><td class="muted">Mode</td><td class="num muted">{{ $bill->payment_mode }}</td></tr>
                        @endif
                        <tr class="bal-row" style="color:{{ (float)$bill->balance == 0.0 ? '#15803d' : '#b91c1c' }};">
                            <td>Balance Due</td>
                            <td class="num">{{ $owner->formatMoney($bill->balance) }}</td>
                        </tr>
                    </table>
                </div>
            </td>
        </tr>
    </table>

    <table class="footer">
        <tr>
            <td class="muted">Generated with RentDiary (Laravel)</td>
            <td class="right" style="width:180px;">
                <div style="border-bottom:1px solid #4f6660; height:28px; margin-bottom:4px;"></div>
                <div class="muted"><strong>{{ $owner->name ?: 'Owner Signature' }}</strong></div>
            </td>
        </tr>
    </table>
</body>
</html>
