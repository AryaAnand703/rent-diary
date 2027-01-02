@extends('layouts.app')
@section('title', 'Monthly Report')

@section('content')
    <div class="month-bar no-print">
        <a href="{{ route('reports.index', ['month' => $prevMonth]) }}" class="btn btn-sm">&larr; Prev</a>
        <div style="display:flex;align-items:center;gap:0.5rem;">
            <span class="month-label">{{ $report['month_label'] }}</span>
            @if ($month !== $currentMonth) <a href="{{ route('reports.index') }}" class="btn btn-soft btn-sm">Today</a> @endif
        </div>
        <a href="{{ route('reports.index', ['month' => $nextMonth]) }}" class="btn btn-sm">Next &rarr;</a>
    </div>

    <div class="action-row no-print">
        <a href="{{ route('reports.whatsapp', ['month' => $month]) }}" class="btn btn-whatsapp btn-grow">WhatsApp Report</a>
        <form method="POST" action="{{ route('reports.email') }}" style="display:inline;">
            @csrf
            <input type="hidden" name="month" value="{{ $month }}">
            <button type="submit" class="btn btn-soft">Email PDF</button>
        </form>
        <a href="{{ route('reports.pdf', ['month' => $month]) }}" class="btn btn-soft">PDF</a>
        <a href="{{ route('reports.csv', ['month' => $month]) }}" class="btn">CSV</a>
        <button type="button" onclick="window.print()" class="btn">Print</button>
    </div>

    <div class="kpi-grid">
        <div class="kpi-box"><div class="kpi-label">Total Expected</div><div class="kpi-value tabular">{{ $owner->formatMoney($report['total_expected']) }}</div></div>
        <div class="kpi-box"><div class="kpi-label">Collected ({{ $report['collection_pct'] }}%)</div><div class="kpi-value ok tabular">{{ $owner->formatMoney($report['total_collected']) }}</div></div>
        <div class="kpi-box"><div class="kpi-label">Pending Due</div><div class="kpi-value {{ $report['total_pending'] > 0 ? 'danger' : 'ok' }} tabular">{{ $owner->formatMoney($report['total_pending']) }}</div></div>
        <div class="kpi-box"><div class="kpi-label">Electricity</div><div class="kpi-value tabular">{{ $owner->formatMoney($report['total_elec']) }}</div><div class="hint">{{ $report['total_elec_units'] }} units</div></div>
    </div>

    <div class="card">
        <h2 class="section-title">Room-by-Room Ledger</h2>
        <div class="table-scroll">
            <table class="report-table">
                <thead><tr><th>Room</th><th>Renter</th><th class="num">Rent</th><th class="num">Elec</th><th class="num">Water/Oth</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Balance</th><th>Status</th></tr></thead>
                <tbody>
                    @forelse ($report['rows'] as $r)
                        <tr>
                            <td><strong>{{ $r['room_number'] }}</strong></td>
                            <td>{{ $r['tenant_name'] }}</td>
                            <td class="num">{{ $r['bill'] ? $owner->formatMoney($r['base_rent']) : '—' }}</td>
                            <td class="num">{{ $r['bill'] ? $owner->formatMoney($r['elec_amount']) : '—' }}</td>
                            <td class="num">{{ $r['bill'] ? $owner->formatMoney($r['water_other']) : '—' }}</td>
                            <td class="num"><strong>{{ $r['bill'] ? $owner->formatMoney($r['total']) : '—' }}</strong></td>
                            <td class="num">{{ $r['bill'] ? $owner->formatMoney($r['paid']) : '—' }}</td>
                            <td class="num">{{ $r['bill'] ? $owner->formatMoney($r['balance']) : '—' }}</td>
                            <td><span class="badge badge-{{ $r['status'] }}">{{ ucfirst($r['status']) }}</span></td>
                        </tr>
                    @empty
                        <tr><td colspan="9" style="text-align:center;padding:1rem;" class="hint">No rooms yet.</td></tr>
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
        </div>
    </div>

    <div class="card no-print">
        <h2 class="section-title">6-Month Collection Trend</h2>
        <div class="trend-chart">
            @foreach ($trend as $t)
                @php
                    $eh = $t['expected'] > 0 ? max(4, (int) round(($t['expected'] / $maxTrend) * 90)) : 3;
                    $ch = $t['collected'] > 0 ? max(4, (int) round(($t['collected'] / $maxTrend) * 90)) : 3;
                @endphp
                <div class="trend-col">
                    <div class="trend-bars">
                        <div class="trend-bar expected" style="height:{{ $eh }}px"></div>
                        <div class="trend-bar collected" style="height:{{ $ch }}px"></div>
                    </div>
                    <span class="hint">{{ $t['label'] }}</span>
                </div>
            @endforeach
        </div>
    </div>
@endsection
