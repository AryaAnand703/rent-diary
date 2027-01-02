@extends('layouts.app')
@section('title', 'All Renters')

@section('content')
    <div class="section-header">
        <div>
            <h2 class="section-title">All Renters</h2>
            <div class="hint">{{ $activeCount }} current{{ $pastCount > 0 ? ' • '.$pastCount.' past' : '' }} &bull; Call, WhatsApp &amp; full details</div>
        </div>
    </div>

    <form method="GET" action="{{ route('renters.index') }}" class="search-row">
        <input type="hidden" name="filter" value="{{ $filter }}">
        <input type="search" name="q" value="{{ $search }}" class="search-input" placeholder="Search name, address, phone or room…">
        <button type="submit" class="btn btn-soft">Search</button>
    </form>

    <div class="chip-row">
        @foreach (['active' => 'Current Renters', 'all' => 'All (incl. Past)', 'aadhaar' => 'Aadhaar Saved', 'due' => 'Has Pending Due'] as $k => $lbl)
            <a href="{{ route('renters.index', ['filter' => $k, 'q' => $search]) }}" class="chip {{ $filter === $k ? 'active' : '' }}">{{ $lbl }}</a>
        @endforeach
    </div>

    <div class="card-list">
        @forelse ($renters as $renter)
            @php
                $due = $renter->isActive() ? (float)($pendingByRoom->get($renter->room_id, 0)) : 0;
                $waDigits = $owner->formatWhatsAppPhone($renter->phone);
                $waHref = $waDigits ? "https://wa.me/{$waDigits}?text=".rawurlencode("Hello {$renter->name},") : '';
            @endphp
            <article class="item-card {{ $renter->isActive() ? ($due > 0 ? 'status-pending' : 'status-paid') : 'status-vacant' }}">
                <div class="item-top">
                    <div class="item-identity">
                        <div class="avatar">{{ $renter->initials() }}</div>
                        <div>
                            <div class="item-title">
                                <span>{{ $renter->name }}</span>
                                <span class="badge badge-unbilled">Room {{ $renter->room?->number ?? '-' }}</span>
                                @if (!$renter->isActive()) <span class="badge badge-vacant">Moved Out</span> @endif
                                @if ($renter->hasAadhaar()) <span class="badge badge-paid">Aadhaar</span> @endif
                            </div>
                            <div class="item-meta">
                                {{ $renter->phone ?: 'No phone saved' }}
                                @if ($due > 0) &bull; <strong style="color:var(--danger);">Due {{ $owner->formatMoney($due) }}</strong> @endif
                            </div>
                        </div>
                    </div>
                </div>
                <div class="info-box"><strong>Address:</strong> {{ $renter->address ?: 'Not added yet' }}</div>
                <div class="card-actions">
                    @if ($renter->phone)
                        <a href="tel:{{ preg_replace('/\s+/', '', $renter->phone) }}" class="btn btn-soft btn-sm">Call</a>
                    @endif
                    @if ($waHref)
                        <a href="{{ $waHref }}" target="_blank" rel="noopener noreferrer" class="btn btn-whatsapp btn-sm">WhatsApp</a>
                    @endif
                    <a href="{{ route('renters.show', $renter) }}" class="btn btn-primary btn-sm">View Details</a>
                </div>
            </article>
        @empty
            <div class="empty-state"><h3>No renters found</h3><p>Assign renters inside the Rooms tab.</p><a href="{{ route('rooms.index') }}" class="btn btn-primary">Go to Rooms</a></div>
        @endforelse
    </div>
@endsection
