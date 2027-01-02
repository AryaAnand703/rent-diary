<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <style>
        body { font-family: "DejaVu Sans", sans-serif; color: #10231f; font-size: 11px; margin: 0; padding: 20px; }
        .top-bar { height: 6px; background: #0f766e; margin-bottom: 16px; }
        table.header { width: 100%; border-bottom: 2px solid #0f766e; padding-bottom: 10px; margin-bottom: 14px; }
        .brand { font-size: 19px; font-weight: bold; color: #0f766e; }
        .muted { color: #4f6660; font-size: 10px; }
        .right { text-align: right; }
        table.kpis { width: 100%; border-spacing: 8px 0; margin: 0 -8px 14px; }
        table.kpis td { background: #f2f7f5; border: 1px solid #d4e1dc; border-radius: 6px; padding: 10px; text-align: center; width: 33.3%; }
        .kpi-lbl { font-size: 9px; color: #546a64; font-weight: bold; text-transform: uppercase; }
        .kpi-val { font-size: 16px; font-weight: bold; margin-top: 3px; }
        table.items { width: 100%; border-collapse: collapse; margin-top: 10px; }
        table.items th { background: #0f766e; color: #fff; padding: 7px 6px; text-align: left; font-size: 9px; text-transform: uppercase; }
        table.items td { padding: 7px 6px; border-bottom: 1px solid #dde6e3; }
        table.items tfoot td { background: #eff4f2; font-weight: bold; border-top: 1.5px solid #b9cbc5; }
        .num { text-align: right; }
        .footer { border-top: 1px dashed #cbd5d1; margin-top: 32px; padding-top: 10px; width: 100%; }
    </style>
</head>
<body>
    <div class="top-bar"></div>
    <table class="header">
        <tr>
            <td>
                <div class="brand">{{ $owner->property_name }}</div>
                <div class="muted">
                    @if ($owner->name) Owner: {{ $owner->name }} @endif
                    @if ($owner->owner_phone) &bull; Ph: {{ $owner->owner_phone }} @endif
                </div>
                @if ($owner->property_address)
                    <div class="muted">{{ $owner->property_address }}</div>
                @endif
            </td>
            <td class="right">
                <div style="font-size:14px;font-weight:bold;">MONTHLY REPORT</div>
                <div class="muted">Month: <strong>{{ $report['month_label'] }}</strong></div>
                <div class="muted">Date: {{ now()->format('d M Y') }}</div>
            </td>
        </tr>
    </table>

    <table class="kpis">
        <tr>
            <td><div class="kpi-lbl">Total Expected</div><div class="kpi-val">{{ $owner->formatMoney($report['total_expected']) }}</div></td>
            <td><div class="kpi-lbl">Collected ({{ $report['collection_pct'] }}%)</div><div class="kpi-val" style="color:#15803d;">{{ $owner->formatMoney($report['total_collected']) }}</div></td>
            <td><div class="kpi-lbl">Pending Due</div><div class="kpi-val" style="color:{{ $report['total_pending'] > 0 ? '#b91c1c' : '#15803d' }};">{{ $owner->formatMoney($report['total_pending']) }}</div></td>
        </tr>
    </table>

    <div class="muted" style="margin-bottom:8px;">
        Rooms: <strong>{{ $report['counts']['occupied'] }} Occupied / {{ $report['counts']['vacant'] }} Vacant</strong> &bull;
        Bills: <strong>{{ $report['counts']['paid'] }} Paid, {{ $report['counts']['partial'] }} Partial, {{ $report['counts']['pending'] }} Pending</strong>
    </div>

    <table class="items">
        <thead>
            <tr>
                <th>Room</th>
                <th>Renter</th>
                <th class="num">Rent</th>
                <th class="num">Elec</th>
                <th class="num">Water/Oth</th>
                <th class="num">Total</th>
                <th class="num">Paid</th>
                <th class="num">Balance</th>
                <th class="right">Status</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($report['rows'] as $row)
                <tr>
                    <td><strong>{{ $row['room_number'] }}</strong></td>
                    <td>{{ $row['tenant_name'] }}</td>
                    <td class="num">{{ $row['bill'] ? $owner->formatMoney($row['base_rent']) : '—' }}</td>
                    <td class="num">{{ $row['bill'] ? $owner->formatMoney($row['elec_amount']) : '—' }}</td>
                    <td class="num">{{ $row['bill'] ? $owner->formatMoney($row['water_other']) : '—' }}</td>
                    <td class="num"><strong>{{ $row['bill'] ? $owner->formatMoney($row['total']) : '—' }}</strong></td>
                    <td class="num" style="color:#15803d;">{{ $row['bill'] ? $owner->formatMoney($row['paid']) : '—' }}</td>
                    <td class="num" style="color:{{ $row['balance'] > 0 ? '#b91c1c' : '#4f6660' }};">{{ $row['bill'] ? $owner->formatMoney($row['balance']) : '—' }}</td>
                    <td class="right" style="font-size:9px;font-weight:bold;">{{ strtoupper($row['status']) }}</td>
                </tr>
            @empty
                <tr><td colspan="9" style="text-align:center;padding:16px;" class="muted">No rooms recorded for this month.</td></tr>
            @endforelse
        </tbody>
        <tfoot>
            <tr>
                <td colspan="2">TOTAL</td>
                <td class="num">{{ $owner->formatMoney($report['total_rent']) }}</td>
                <td class="num">{{ $owner->formatMoney($report['total_elec']) }}</td>
                <td class="num">{{ $owner->formatMoney($report['total_water'] + $report['total_other']) }}</td>
                <td class="num">{{ $owner->formatMoney($report['total_expected']) }}</td>
                <td class="num">{{ $owner->formatMoney($report['total_collected']) }}</td>
                <td class="num">{{ $owner->formatMoney($report['total_pending']) }}</td>
                <td></td>
            </tr>
        </tfoot>
    </table>

    <table class="footer">
        <tr>
            <td class="muted">Generated automatically with RentDiary (Laravel)</td>
            <td class="right" style="width:180px;">
                <div style="border-bottom:1px solid #4f6660; height:26px; margin-bottom:4px;"></div>
                <div class="muted"><strong>{{ $owner->name ?: 'Owner Signature' }}</strong></div>
            </td>
        </tr>
    </table>
</body>
</html>
