@extends('layouts.app')
@section('title', 'Bill PDF & WhatsApp')

@section('content')
    <div class="section-header">
        <h2 class="section-title">Room {{ $bill->room_number_snapshot }} — {{ $bill->monthLabel() }}</h2>
        <a href="{{ route('diary.index', ['month' => $bill->month]) }}" class="btn btn-sm">&larr; Back</a>
    </div>

    <div class="chip-row">
        <a href="{{ route('bills.whatsapp', ['bill' => $bill, 'mode' => 'bill']) }}" class="chip {{ $mode === 'bill' ? 'active' : '' }}">Rent Bill</a>
        <a href="{{ route('bills.whatsapp', ['bill' => $bill, 'mode' => 'reminder']) }}" class="chip {{ $mode === 'reminder' ? 'active' : '' }}">Reminder</a>
        <a href="{{ route('bills.whatsapp', ['bill' => $bill, 'mode' => 'receipt']) }}" class="chip {{ $mode === 'receipt' ? 'active' : '' }}">Receipt</a>
    </div>

    <div class="invoice-paper">
        <div class="inv-header">
            <div>
                <div class="inv-brand">{{ $owner->property_name }}</div>
                @if ($owner->name || $owner->owner_phone)
                    <div class="hint">{{ $owner->name ? 'Owner: '.$owner->name : '' }} {{ $owner->owner_phone ? '• '.$owner->owner_phone : '' }}</div>
                @endif
                @if ($owner->property_address) <div class="hint">{{ $owner->property_address }}</div> @endif
            </div>
            <div style="text-align:right;">
                <div style="font-weight:800;">{{ (float)$bill->balance == 0.0 ? 'PAYMENT RECEIPT' : 'RENT BILL' }}</div>
                <div class="hint">Bill No: <strong>{{ $bill->invoiceCode() }}</strong></div>
                <div class="hint">Room {{ $bill->room_number_snapshot }} &bull; {{ $bill->monthLabel() }}</div>
            </div>
        </div>

        <div>
            <div class="hint" style="font-weight:700;text-transform:uppercase;">Billed To</div>
            <div style="font-size:1.05rem;font-weight:800;">{{ $bill->tenant_name_snapshot }}</div>
            @if ($phone) <div class="hint">Phone: {{ $phone }}</div> @endif
        </div>

        <table class="inv-table">
            <thead><tr><th>Description</th><th class="num">Amount</th></tr></thead>
            <tbody>
                <tr><td><strong>Monthly Room Rent</strong></td><td class="num tabular">{{ $owner->formatMoney($bill->base_rent) }}</td></tr>
                @if ((float)$bill->elec_amount > 0 || (float)$bill->elec_units > 0)
                    <tr><td><strong>Electricity</strong> ({{ $bill->elec_units }} units)</td><td class="num tabular">{{ $owner->formatMoney($bill->elec_amount) }}</td></tr>
                @endif
                @if ((float)$bill->water_charge > 0)
                    <tr><td><strong>Water / Maint.</strong></td><td class="num tabular">{{ $owner->formatMoney($bill->water_charge) }}</td></tr>
                @endif
                @if ((float)$bill->other_charge > 0)
                    <tr><td><strong>{{ $bill->other_label ?: 'Other' }}</strong></td><td class="num tabular">{{ $owner->formatMoney($bill->other_charge) }}</td></tr>
                @endif
                @if ((float)$bill->prev_due > 0)
                    <tr><td><strong>Previous Due</strong></td><td class="num tabular">{{ $owner->formatMoney($bill->prev_due) }}</td></tr>
                @endif
                @if ((float)$bill->discount > 0)
                    <tr style="color:var(--ok);"><td><strong>Discount</strong></td><td class="num tabular">-{{ $owner->formatMoney($bill->discount) }}</td></tr>
                @endif
            </tbody>
        </table>

        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.8rem;flex-wrap:wrap;">
            <div>
                <span class="inv-stamp inv-stamp-{{ $bill->status }}">{{ strtoupper($bill->status) }}</span>
                @if ((float)$bill->balance > 0 && $owner->upi_id)
                    <div class="info-box" style="margin-top:0.5rem;"><strong>UPI:</strong> {{ $owner->upi_id }}</div>
                @endif
            </div>
            <div class="inv-totals">
                <div class="inv-total-row"><span>Total Payable</span><strong class="tabular">{{ $owner->formatMoney($bill->total) }}</strong></div>
                <div class="inv-total-row"><span>Paid</span><span class="tabular">{{ $owner->formatMoney($bill->paid_amount) }}</span></div>
                <div class="inv-total-row inv-balance {{ (float)$bill->balance == 0.0 ? 'zero' : '' }}"><span>Balance Due</span><strong class="tabular">{{ $owner->formatMoney($bill->balance) }}</strong></div>
            </div>
        </div>
    </div>

    <div class="card">
        <details>
            <summary>Optional: View / copy WhatsApp text caption</summary>
            <textarea readonly style="width:100%;min-height:160px;margin-top:0.5rem;padding:0.65rem;border:1px solid var(--border);border-radius:10px;font-family:monospace;font-size:0.82rem;">{{ $caption }}</textarea>
        </details>
    </div>

    <div class="action-row">
        <a href="{{ route('bills.pdf', $bill) }}" class="btn btn-soft btn-grow">Download PDF</a>
        <a href="{{ $waUrl }}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-grow">Send on WhatsApp</a>
        <button type="button" onclick="window.print()" class="btn">Print</button>
    </div>
@endsection
