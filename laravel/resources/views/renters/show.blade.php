@extends('layouts.app')
@section('title', $renter->name)

@section('content')
    @php
        $waDigits = $owner->formatWhatsAppPhone($renter->phone);
        $waHref = $waDigits ? "https://wa.me/{$waDigits}?text=".rawurlencode("Hello {$renter->name},") : '';
    @endphp
    <div class="section-header">
        <h2 class="section-title">Renter Details</h2>
        <a href="{{ route('renters.index') }}" class="btn btn-sm">&larr; All Renters</a>
    </div>

    <div class="card" style="display:flex;flex-direction:column;gap:0.9rem;">
        <div style="display:flex;align-items:center;gap:0.85rem;">
            <div class="avatar avatar-lg">{{ $renter->initials() }}</div>
            <div>
                <div style="font-size:1.15rem;font-weight:800;">{{ $renter->name }}</div>
                <div class="hint">Room {{ $renter->room?->number ?? '-' }} &bull; {{ $renter->room?->type }} {{ $renter->room?->floor ? '• '.$renter->room->floor : '' }}</div>
                <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.25rem;">
                    <span class="badge {{ $renter->isActive() ? 'badge-paid' : 'badge-vacant' }}">{{ $renter->isActive() ? 'Current Renter' : 'Moved Out' }}</span>
                    @if ($renter->isActive() && $pendingTotal > 0)
                        <span class="badge badge-pending">Pending {{ $owner->formatMoney($pendingTotal) }}</span>
                    @endif
                </div>
            </div>
        </div>

        <div class="action-row">
            @if ($renter->phone) <a href="tel:{{ preg_replace('/\s+/', '', $renter->phone) }}" class="btn btn-soft btn-grow">Call {{ $renter->phone }}</a> @endif
            @if ($waHref) <a href="{{ $waHref }}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-grow">WhatsApp</a> @endif
            @if ($renter->emergency_contact) <a href="tel:{{ preg_replace('/\s+/', '', $renter->emergency_contact) }}" class="btn btn-grow">Emergency Call</a> @endif
        </div>

        <div class="detail-list">
            <div class="detail-row"><span class="detail-label">Phone Number</span><span class="detail-val">{{ $renter->phone ?: '—' }}</span></div>
            <div class="detail-row"><span class="detail-label">Permanent Address</span><span class="detail-val">{{ $renter->address ?: '—' }}</span></div>
            <div class="detail-row"><span class="detail-label">Monthly Rent</span><span class="detail-val tabular">{{ $owner->formatMoney($renter->room?->base_rent ?? 0) }}</span></div>
            <div class="detail-row"><span class="detail-label">Security Deposit</span><span class="detail-val tabular">{{ $owner->formatMoney($renter->deposit) }}</span></div>
            <div class="detail-row"><span class="detail-label">Move-in Date</span><span class="detail-val">{{ $renter->move_in_date?->format('d M Y') ?? '—' }}</span></div>
            @if ($renter->move_out_date)
                <div class="detail-row"><span class="detail-label">Move-out Date</span><span class="detail-val">{{ $renter->move_out_date->format('d M Y') }}</span></div>
            @endif
            <div class="detail-row"><span class="detail-label">No. of People</span><span class="detail-val">{{ $renter->occupants }}</span></div>
            <div class="detail-row"><span class="detail-label">ID Proof Note</span><span class="detail-val">{{ $renter->id_proof_note ?: '—' }}</span></div>
            <div class="detail-row"><span class="detail-label">Emergency Contact</span><span class="detail-val">{{ $renter->emergency_contact ?: '—' }}</span></div>
        </div>

        <div>
            <div style="font-weight:700;margin-bottom:0.45rem;">Aadhaar Card Documents (Private Storage)</div>
            <div class="doc-grid">
                @foreach (['front' => 'Aadhaar Front', 'back' => 'Aadhaar Back'] as $side => $label)
                    @php
                        $path = $renter->{"aadhaar_{$side}_path"};
                        $name = $renter->{"aadhaar_{$side}_name"};
                        $mime = $renter->{"aadhaar_{$side}_mime"};
                    @endphp
                    <div class="doc-card">
                        <strong style="font-size:0.84rem;">{{ $label }}</strong>
                        @if ($path)
                            @if (str_starts_with((string)$mime, 'image/'))
                                <img src="{{ route('renters.aadhaar', [$renter, $side]) }}" alt="{{ $label }}" class="doc-thumb">
                            @else
                                <div class="info-box">PDF: {{ $name }}</div>
                            @endif
                            <div class="action-row">
                                <a href="{{ route('renters.aadhaar', [$renter, $side]) }}" target="_blank" class="btn btn-sm btn-soft">View</a>
                                <a href="{{ route('renters.aadhaar', [$renter, $side, 'download' => 1]) }}" class="btn btn-sm">Download</a>
                            </div>
                        @else
                            <div class="hint">Not uploaded</div>
                        @endif
                    </div>
                @endforeach
            </div>
        </div>

        @if ($renter->isActive() && $renter->room)
            <div class="action-row">
                <a href="{{ route('rooms.renter.edit', $renter->room) }}" class="btn btn-soft btn-grow">Edit Renter / Upload Aadhaar</a>
                <a href="{{ route('bills.create', ['room_id' => $renter->room->id]) }}" class="btn btn-primary btn-grow">Create Bill</a>
            </div>
        @endif
    </div>

    @if ($bills->isNotEmpty())
        <div class="card">
            <h3 class="section-title" style="margin-bottom:0.55rem;">Billing History</h3>
            <div class="detail-list">
                @foreach ($bills as $b)
                    <div class="detail-row" style="align-items:center;">
                        <div>
                            <strong>{{ $b->monthLabel() }}</strong>
                            <div class="hint">Total {{ $owner->formatMoney($b->total) }} &bull; Paid {{ $owner->formatMoney($b->paid_amount) }}</div>
                        </div>
                        <div style="display:flex;gap:0.4rem;align-items:center;">
                            <span class="badge badge-{{ $b->status }}">{{ ucfirst($b->status) }}</span>
                            <a href="{{ route('bills.pdf', $b) }}" class="btn btn-sm">PDF</a>
                        </div>
                    </div>
                @endforeach
            </div>
        </div>
    @endif
@endsection
