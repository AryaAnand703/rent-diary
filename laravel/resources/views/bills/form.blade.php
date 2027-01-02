@extends('layouts.app')
@section('title', $bill ? 'Edit Bill' : 'Create Bill')

@section('content')
    <div class="section-header">
        <h2 class="section-title">{{ $bill ? 'Edit Bill — Room '.$bill->room_number_snapshot : 'Create Rent Bill' }}</h2>
        <a href="{{ route('diary.index', ['month' => $month]) }}" class="btn btn-sm">&larr; Back</a>
    </div>

    @if ($rooms->isEmpty())
        <div class="empty-state">
            <h3>Add a room first</h3>
            <p>You need at least one room before creating a bill.</p>
            <a href="{{ route('rooms.index') }}" class="btn btn-primary">Go to Rooms</a>
        </div>
    @else
        <div class="card">
            <form method="POST" action="{{ route('bills.save') }}" class="form-grid" id="bill-form">
                @csrf
                @if ($bill) <input type="hidden" name="bill_id" value="{{ $bill->id }}"> @endif
                <div class="form-row-2">
                    <div class="field">
                        <label for="room_id">Room *</label>
                        <select id="room_id" name="room_id" required>
                            @foreach ($rooms as $r)
                                <option value="{{ $r->id }}"
                                    data-rent="{{ $r->base_rent }}"
                                    data-rate="{{ $r->elec_rate }}"
                                    data-water="{{ $r->water_charge }}"
                                    data-meter="{{ $r->last_meter_reading }}"
                                    data-tenant="{{ $r->activeRenter?->name ?? 'Tenant' }}"
                                    @selected($selectedRoom?->id === $r->id)>
                                    Room {{ $r->number }} — {{ $r->activeRenter?->name ?? 'Vacant' }}
                                </option>
                            @endforeach
                        </select>
                    </div>
                    <div class="field">
                        <label for="month">Billing Month *</label>
                        <input type="month" id="month" name="month" value="{{ old('month', $month) }}" required>
                    </div>
                </div>
                <div class="form-row-2">
                    <div class="field">
                        <label for="tenant_name_snapshot">Renter Name</label>
                        <input type="text" id="tenant_name_snapshot" name="tenant_name_snapshot" value="{{ old('tenant_name_snapshot', $bill?->tenant_name_snapshot ?? $selectedRoom?->activeRenter?->name) }}">
                    </div>
                    <div class="field">
                        <label for="base_rent">Room Rent *</label>
                        <input type="number" step="0.01" min="0" id="base_rent" name="base_rent" value="{{ old('base_rent', $bill?->base_rent ?? $selectedRoom?->base_rent ?? 0) }}" required>
                    </div>
                </div>

                <div class="card" style="background:var(--surface-alt);border-style:dashed;padding:0.85rem;">
                    <div style="font-weight:700;font-size:0.84rem;margin-bottom:0.5rem;">Electricity Meter Calculation</div>
                    <div class="form-row-2">
                        <div class="field"><label>Prev Reading</label><input type="number" step="0.01" min="0" id="prev_meter" name="prev_meter" value="{{ old('prev_meter', $bill?->prev_meter ?? $carry['prev_meter']) }}"></div>
                        <div class="field"><label>Current Reading</label><input type="number" step="0.01" min="0" id="curr_meter" name="curr_meter" value="{{ old('curr_meter', $bill?->curr_meter) }}" placeholder="Enter new reading"></div>
                    </div>
                    <div class="form-row-2" style="margin-top:0.5rem;">
                        <div class="field"><label>Rate / Unit</label><input type="number" step="0.01" min="0" id="elec_rate" name="elec_rate" value="{{ old('elec_rate', $bill?->elec_rate ?? $selectedRoom?->elec_rate ?? $owner->default_elec_rate) }}"></div>
                        <div class="field"><label>Direct Amount (opt.)</label><input type="number" step="0.01" min="0" id="elec_amount_override" name="elec_amount_override" value="{{ old('elec_amount_override', $bill?->elec_amount_override) }}" placeholder="Auto"></div>
                    </div>
                    <div class="hint" id="elec-calc-hint" style="margin-top:0.4rem;">Units: 0 &bull; Electricity: {{ $owner->currency }}0</div>
                </div>

                <div class="form-row-2">
                    <div class="field"><label>Water / Maint.</label><input type="number" step="0.01" min="0" id="water_charge" name="water_charge" value="{{ old('water_charge', $bill?->water_charge ?? $selectedRoom?->water_charge ?? 0) }}"></div>
                    <div class="field"><label>Previous Pending Due</label><input type="number" step="0.01" min="0" id="prev_due" name="prev_due" value="{{ old('prev_due', $bill?->prev_due ?? $carry['prev_due']) }}"></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Other Label</label><input type="text" name="other_label" value="{{ old('other_label', $bill?->other_label) }}" placeholder="e.g. Wi-Fi"></div>
                    <div class="field"><label>Other Amount</label><input type="number" step="0.01" min="0" id="other_charge" name="other_charge" value="{{ old('other_charge', $bill?->other_charge ?? 0) }}"></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Discount</label><input type="number" step="0.01" min="0" id="discount" name="discount" value="{{ old('discount', $bill?->discount ?? 0) }}"></div>
                    <div class="field"><label>Amount Paid</label><input type="number" step="0.01" min="0" id="paid_amount" name="paid_amount" value="{{ old('paid_amount', $bill?->paid_amount ?? 0) }}"></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Payment Mode</label>
                        <select name="payment_mode">
                            @foreach (['Cash', 'UPI', 'Bank Transfer', 'Other'] as $pm)
                                <option value="{{ $pm }}" @selected(old('payment_mode', $bill?->payment_mode ?? 'Cash') === $pm)>{{ $pm }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div class="field"><label>Paid Date</label><input type="date" name="paid_date" value="{{ old('paid_date', $bill?->paid_date?->toDateString()) }}"></div>
                </div>
                <div class="field"><label>Notes (optional)</label><input type="text" name="notes" value="{{ old('notes', $bill?->notes) }}" placeholder="Optional bill note"></div>

                <div class="info-box" id="bill-live-total" style="font-size:0.95rem;">Total Payable: <strong>{{ $owner->currency }}0</strong></div>

                <div class="action-row">
                    <button type="submit" name="after" value="diary" class="btn btn-primary btn-grow">Save Bill</button>
                    <button type="submit" name="after" value="pdf" class="btn btn-whatsapp btn-grow">Save &amp; PDF / WhatsApp</button>
                </div>
            </form>

            @if ($bill)
                <form method="POST" action="{{ route('bills.destroy', $bill) }}" style="margin-top:0.75rem;" onsubmit="return confirm('Delete this bill permanently?');">
                    @csrf @method('DELETE')
                    <button type="submit" class="btn btn-danger btn-sm">Delete Bill</button>
                </form>
            @endif
        </div>
    @endif
@endsection

@push('scripts')
<script>
(() => {
    const cur = @json($owner->currency ?: '₹');
    const v = id => Number(document.getElementById(id)?.value) || 0;
    const calc = () => {
        const prev = v('prev_meter'), currRaw = document.getElementById('curr_meter')?.value;
        const curr = currRaw === '' ? null : Number(currRaw);
        const rate = v('elec_rate');
        const units = (curr !== null && curr >= prev) ? +(curr - prev).toFixed(2) : 0;
        const ov = document.getElementById('elec_amount_override')?.value;
        const elec = ov !== '' ? Math.max(0, Number(ov)) : +(units * rate).toFixed(2);
        const total = Math.max(0, +(v('base_rent') + elec + v('water_charge') + v('other_charge') + v('prev_due') - v('discount')).toFixed(2));
        const bal = Math.max(0, +(total - v('paid_amount')).toFixed(2));
        document.getElementById('elec-calc-hint').textContent = `Units: ${units} • Electricity: ${cur}${elec}`;
        document.getElementById('bill-live-total').innerHTML = `Total Payable: <strong>${cur}${total}</strong> &nbsp;|&nbsp; Balance Due: <strong style="color:${bal === 0 ? '#15803d' : '#b91c1c'}">${cur}${bal}</strong>`;
    };
    document.getElementById('bill-form')?.addEventListener('input', calc);
    document.getElementById('room_id')?.addEventListener('change', (e) => {
        const opt = e.target.selectedOptions[0];
        if (!opt) return;
        document.getElementById('base_rent').value = opt.dataset.rent || 0;
        document.getElementById('elec_rate').value = opt.dataset.rate || 8;
        document.getElementById('water_charge').value = opt.dataset.water || 0;
        document.getElementById('prev_meter').value = opt.dataset.meter || 0;
        document.getElementById('tenant_name_snapshot').value = opt.dataset.tenant || '';
        calc();
    });
    calc();
})();
</script>
@endpush
