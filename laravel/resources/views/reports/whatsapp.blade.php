@extends('layouts.app')
@section('title', 'Monthly Report PDF')

@section('content')
    <div class="section-header">
        <h2 class="section-title">Monthly Report PDF — {{ $report['month_label'] }}</h2>
        <a href="{{ route('reports.index', ['month' => $report['month']]) }}" class="btn btn-sm">&larr; Back</a>
    </div>

    <div class="invoice-paper">
        <div class="inv-header">
            <div>
                <div class="inv-brand">{{ $owner->property_name }}</div>
                <div class="hint">{{ $owner->name ? 'Owner: '.$owner->name : '' }} {{ $owner->owner_phone ? '• '.$owner->owner_phone : '' }}</div>
            </div>
            <div style="text-align:right;">
                <div style="font-weight:800;">MONTHLY REPORT</div>
                <div class="hint">{{ $report['month_label'] }}</div>
            </div>
        </div>

        <div class="summary-grid" style="grid-template-columns:repeat(3,1fr);">
            <div class="info-box" style="text-align:center;"><div class="hint">Expected</div><strong class="tabular">{{ $owner->formatMoney($report['total_expected']) }}</strong></div>
            <div class="info-box" style="text-align:center;background:var(--ok-soft);color:var(--ok);"><div class="hint">Collected ({{ $report['collection_pct'] }}%)</div><strong class="tabular">{{ $owner->formatMoney($report['total_collected']) }}</strong></div>
            <div class="info-box" style="text-align:center;background:var(--danger-soft);color:var(--danger);"><div class="hint">Pending</div><strong class="tabular">{{ $owner->formatMoney($report['total_pending']) }}</strong></div>
        </div>

        <table class="inv-table">
            <thead><tr><th>Room</th><th>Renter</th><th class="num">Total</th><th class="num">Paid</th><th class="num">Status</th></tr></thead>
            <tbody>
                @forelse ($report['rows'] as $r)
                    <tr>
                        <td><strong>{{ $r['room_number'] }}</strong></td>
                        <td>{{ $r['tenant_name'] }}</td>
                        <td class="num tabular">{{ $r['bill'] ? $owner->formatMoney($r['total']) : '—' }}</td>
                        <td class="num tabular">{{ $r['bill'] ? $owner->formatMoney($r['paid']) : '—' }}</td>
                        <td class="num"><span class="badge badge-{{ $r['status'] }}">{{ ucfirst($r['status']) }}</span></td>
                    </tr>
                @empty
                    <tr><td colspan="5" style="text-align:center;">No rooms yet.</td></tr>
                @endforelse
            </tbody>
        </table>
    </div>

    <div class="card">
        <details>
            <summary>Optional: View WhatsApp caption text</summary>
            <textarea readonly style="width:100%;min-height:150px;margin-top:0.5rem;padding:0.65rem;border:1px solid var(--border);border-radius:10px;font-family:monospace;font-size:0.82rem;">{{ $caption }}</textarea>
        </details>
    </div>

    <div class="action-row">
        <a href="{{ route('reports.pdf', ['month' => $report['month']]) }}" class="btn btn-soft btn-grow">Download PDF</a>
        <form method="POST" action="{{ route('reports.email') }}" style="flex:1 1 140px;">
            @csrf
            <input type="hidden" name="month" value="{{ $report['month'] }}">
            <button type="submit" class="btn btn-primary" style="width:100%;">Email PDF to Me</button>
        </form>
        <a href="https://wa.me/?text={{ rawurlencode($caption) }}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-grow">Send on WhatsApp</a>
    </div>
@endsection
