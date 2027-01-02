@extends('layouts.app')
@section('title', 'Settings & About')

@section('content')
    <div class="card" style="display:flex;flex-direction:column;gap:0.8rem;">
        <div class="section-header">
            <div>
                <h2 class="section-title">About &amp; Owner Profile</h2>
                <div class="hint">Visible on rent bills, PDFs &amp; monthly reports</div>
            </div>
            <form method="POST" action="{{ route('logout') }}">
                @csrf
                <button type="submit" class="btn btn-danger btn-sm">Log Out</button>
            </form>
        </div>

        <div style="display:flex;align-items:center;gap:0.85rem;">
            <div class="avatar avatar-lg avatar-owner">{{ $owner->initials() }}</div>
            <div>
                <div style="font-size:1.1rem;font-weight:800;">{{ $owner->property_name }}</div>
                <div class="hint">{{ $owner->name }} {{ $owner->owner_phone ? '• '.$owner->owner_phone : '' }}</div>
                <span class="badge badge-paid" style="margin-top:0.25rem;">Signed in: {{ $owner->email }}</span>
            </div>
        </div>

        <div class="detail-list">
            <div class="detail-row"><span class="detail-label">Owner Name</span><span class="detail-val">{{ $owner->name }}</span></div>
            <div class="detail-row"><span class="detail-label">Gmail</span><span class="detail-val">{{ $owner->email }}</span></div>
            <div class="detail-row"><span class="detail-label">Phone Number</span><span class="detail-val">{{ $owner->owner_phone ?: '—' }}</span></div>
            <div class="detail-row"><span class="detail-label">Property Address</span><span class="detail-val">{{ $owner->property_address ?: '—' }}</span></div>
            <div class="detail-row"><span class="detail-label">UPI ID</span><span class="detail-val">{{ $owner->upi_id ?: '—' }}</span></div>
            <div class="detail-row"><span class="detail-label">Payment Note</span><span class="detail-val">{{ $owner->payment_note ?: '—' }}</span></div>
        </div>

        <details>
            <summary>Edit Owner &amp; Property Details</summary>
            <form method="POST" action="{{ route('settings.owner.update') }}" class="form-grid" style="margin-top:0.65rem;">
                @csrf @method('PUT')
                <div class="form-row-2">
                    <div class="field"><label>Building / Lodge Name *</label><input type="text" name="property_name" value="{{ $owner->property_name }}" required></div>
                    <div class="field"><label>Owner Name *</label><input type="text" name="name" value="{{ $owner->name }}" required></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Owner Phone</label><input type="tel" name="owner_phone" value="{{ $owner->owner_phone }}"></div>
                    <div class="field"><label>UPI ID</label><input type="text" name="upi_id" value="{{ $owner->upi_id }}"></div>
                </div>
                <div class="field"><label>Property Address</label><textarea name="property_address">{{ $owner->property_address }}</textarea></div>
                <div class="field"><label>Payment Note</label><input type="text" name="payment_note" value="{{ $owner->payment_note }}"></div>
                <button type="submit" class="btn btn-primary">Save Owner Details</button>
            </form>
        </details>
    </div>

    <div class="card">
        <div class="section-header" style="margin-bottom:0.6rem;">
            <div>
                <h2 class="section-title">All Renter Contacts</h2>
                <div class="hint">{{ $renters->count() }} active renter(s) &bull; Quick Call, WhatsApp &amp; Address</div>
            </div>
            <a href="{{ route('renters.index') }}" class="btn btn-soft btn-sm">View All</a>
        </div>
        <div class="card-list">
            @forelse ($renters as $r)
                @php
                    $digits = $owner->formatWhatsAppPhone($r->phone);
                    $waHref = $digits ? "https://wa.me/{$digits}?text=".rawurlencode("Hello {$r->name},") : '';
                @endphp
                <div class="info-box" style="display:flex;flex-direction:column;gap:0.4rem;">
                    <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong>{{ $r->name }} <span class="badge badge-unbilled">Room {{ $r->room?->number ?? '-' }}</span></strong>
                        @if ($r->hasAadhaar()) <span class="badge badge-paid">Aadhaar</span> @endif
                    </div>
                    <div class="hint">{{ $r->phone ?: 'No phone' }} &bull; {{ $r->address ?: 'No address added' }}</div>
                    <div class="card-actions">
                        @if ($r->phone) <a href="tel:{{ preg_replace('/\s+/', '', $r->phone) }}" class="btn btn-sm btn-soft">Call</a> @endif
                        @if ($waHref) <a href="{{ $waHref }}" target="_blank" class="btn btn-whatsapp btn-sm">WhatsApp</a> @endif
                        <a href="{{ route('renters.show', $r) }}" class="btn btn-sm">Details</a>
                    </div>
                </div>
            @empty
                <div class="info-box">No active renters yet.</div>
            @endforelse
        </div>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:0.65rem;">
        <h2 class="section-title">Automated Monthly Email Report</h2>
        <div class="info-box">
            Recipient Gmail: <strong>{{ $owner->email }}</strong><br>
            Last sent: <strong>{{ $owner->last_emailed_report_month ?: 'Not sent yet' }}</strong><br>
            Schedule: <strong>1st of every month at 09:00</strong> (<code>php artisan schedule:work</code>)
        </div>
        <form method="POST" action="{{ route('settings.auto-email') }}">
            @csrf
            <label class="switch-label">
                <span>Enable automatic monthly email</span>
                <input type="checkbox" name="auto_email_report" value="1" @checked($owner->auto_email_report) onchange="this.form.submit()">
            </label>
        </form>
        <form method="POST" action="{{ route('reports.email') }}">
            @csrf
            <input type="hidden" name="month" value="{{ $prevMonth }}">
            <button type="submit" class="btn btn-primary" style="width:100%;">Email {{ $prevMonthLabel }} Report PDF Now</button>
        </form>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:0.65rem;">
        <h2 class="section-title">Data Backup</h2>
        <a href="{{ route('settings.backup') }}" class="btn btn-soft">Download JSON Backup</a>
    </div>

    <div class="card">
        <h2 class="section-title" style="margin-bottom:0.65rem;">About RentDiary</h2>
        <div class="kpi-grid">
            <div class="kpi-box"><div class="kpi-label">Rooms</div><div class="kpi-value">{{ $stats['rooms'] }}</div></div>
            <div class="kpi-box"><div class="kpi-label">Renters</div><div class="kpi-value">{{ $stats['renters'] }}</div></div>
            <div class="kpi-box"><div class="kpi-label">Bills</div><div class="kpi-value">{{ $stats['bills'] }}</div></div>
            <div class="kpi-box"><div class="kpi-label">Aadhaar</div><div class="kpi-value">{{ $stats['aadhaar_files'] }}</div></div>
        </div>
    </div>
@endsection
