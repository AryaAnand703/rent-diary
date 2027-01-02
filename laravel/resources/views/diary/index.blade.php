@extends('layouts.app')
@section('title', 'Diary')

@section('content')
    <div class="month-bar">
        <a href="{{ route('diary.index', ['month' => $prevMonth]) }}" class="btn btn-sm">&larr; Prev</a>
        <div style="display:flex;align-items:center;gap:0.5rem;">
            <span class="month-label">{{ $report['month_label'] }}</span>
            @if ($month !== $currentMonth)
                <a href="{{ route('diary.index') }}" class="btn btn-soft btn-sm">Today</a>
            @endif
        </div>
        <a href="{{ route('diary.index', ['month' => $nextMonth]) }}" class="btn btn-sm">Next &rarr;</a>
    </div>

    <div class="summary-hero">
        <div class="summary-hero-top">
            <div>
                <div class="summary-kicker">Collected &bull; {{ $report['month_label'] }}</div>
                <div class="summary-big tabular">{{ $owner->formatMoney($report['total_collected']) }}</div>
            </div>
            <div class="summary-pct tabular">{{ $report['collection_pct'] }}%</div>
        </div>
        <div class="progress-track"><div class="progress-fill" style="width:{{ min(100, $report['collection_pct']) }}%"></div></div>
        <div class="summary-grid">
            <div class="summary-stat"><div class="summary-stat-label">Expected</div><div class="summary-stat-value tabular">{{ $owner->formatMoney($report['total_expected']) }}</div></div>
            <div class="summary-stat"><div class="summary-stat-label">Pending</div><div class="summary-stat-value tabular">{{ $owner->formatMoney($report['total_pending']) }}</div></div>
            <div class="summary-stat"><div class="summary-stat-label">Rooms</div><div class="summary-stat-value tabular">{{ $report['counts']['occupied'] }}/{{ $report['counts']['total_rooms'] }}</div></div>
        </div>
        <div class="summary-pills">
            <span class="hero-pill">{{ $report['counts']['paid'] }} Paid</span>
            <span class="hero-pill">{{ $report['counts']['partial'] }} Partial</span>
            <span class="hero-pill">{{ $report['counts']['pending'] }} Pending</span>
            @if ($report['counts']['unbilled'] > 0)
                <span class="hero-pill">{{ $report['counts']['unbilled'] }} Not billed</span>
            @endif
            <span class="hero-pill">{{ $report['counts']['vacant'] }} Vacant</span>
        </div>
    </div>

    <div class="action-row">
        <a href="{{ route('bills.create', ['month' => $month]) }}" class="btn btn-primary btn-grow">+ Create Bill</a>
        @if ($report['counts']['unbilled'] > 0)
            <form method="POST" action="{{ route('bills.autofill') }}" style="flex:1 1 160px;">
                @csrf
                <input type="hidden" name="month" value="{{ $month }}">
                <button type="submit" class="btn btn-soft" style="width:100%;">Auto-fill {{ $report['counts']['unbilled'] }} Room(s)</button>
            </form>
        @endif
    </div>

    <form method="GET" action="{{ route('diary.index') }}" class="search-row">
        <input type="hidden" name="month" value="{{ $month }}">
        <input type="hidden" name="filter" value="{{ $filter }}">
        <input type="search" name="q" value="{{ $search }}" class="search-input" placeholder="Search room number or renter name…">
        <button type="submit" class="btn btn-soft">Search</button>
    </form>

    <div class="chip-row">
        @foreach (['all' => 'All', 'pending' => 'Pending', 'partial' => 'Partial', 'paid' => 'Paid', 'unbilled' => 'Not Billed', 'vacant' => 'Vacant'] as $k => $lbl)
            <a href="{{ route('diary.index', ['month' => $month, 'filter' => $k, 'q' => $search]) }}" class="chip {{ $filter === $k ? 'active' : '' }}">{{ $lbl }}</a>
        @endforeach
    </div>

    <div class="card-list">
        @if ($report['counts']['total_rooms'] === 0)
            <div class="empty-state">
                <h3>Start Your Room Rent Diary</h3>
                <p>Add your first room &amp; renter to start creating monthly bills, PDF receipts, and WhatsApp reminders.</p>
                <a href="{{ route('rooms.index') }}" class="btn btn-primary">+ Add First Room</a>
            </div>
        @elseif (count($rows) === 0)
            <div class="empty-state">
                <h3>No matching entries</h3>
                <p>Try clearing your search or choosing another status filter.</p>
            </div>
        @else
            @foreach ($rows as $row)
                @php $b = $row['bill']; @endphp
                @if ($b)
                    <article class="item-card status-{{ $row['status'] }}">
                        <div class="item-top">
                            <div class="item-identity">
                                <div class="room-badge">{{ $row['room_number'] }}</div>
                                <div>
                                    <div class="item-title">
                                        <span>{{ $row['tenant_name'] }}</span>
                                        <span class="badge badge-{{ $row['status'] }}">{{ ucfirst($row['status']) }}</span>
                                    </div>
                                    <div class="item-meta">{{ $row['tenant_phone'] ?: 'No phone saved' }}</div>
                                </div>
                            </div>
                            <div class="item-amount-block">
                                <div class="item-amount tabular">{{ $owner->formatMoney($row['total']) }}</div>
                                <div class="item-sub tabular">
                                    @if ($row['status'] === 'paid')
                                        {{ $b->paid_date ? 'Paid '.$b->paid_date->format('d M Y') : 'Paid in full' }}
                                    @else
                                        Due {{ $owner->formatMoney($row['balance']) }}
                                    @endif
                                </div>
                            </div>
                        </div>
                        <div class="breakdown">
                            <span>Rent <strong>{{ $owner->formatMoney($row['base_rent']) }}</strong></span>
                            @if ($row['elec_amount'] > 0 || $row['elec_units'] > 0)
                                <span>Elec <strong>{{ $owner->formatMoney($row['elec_amount']) }}</strong> ({{ $row['elec_units'] }}u)</span>
                            @endif
                            @if ($row['water_other'] > 0)
                                <span>Water/Oth <strong>{{ $owner->formatMoney($row['water_other']) }}</strong></span>
                            @endif
                            @if ($row['prev_due'] > 0)
                                <span>Prev Due <strong>{{ $owner->formatMoney($row['prev_due']) }}</strong></span>
                            @endif
                        </div>
                        <details>
                            <summary>{{ $row['balance'] > 0 ? 'Record Payment' : 'Update Payment' }}</summary>
                            <form method="POST" action="{{ route('bills.payment', $b) }}" class="form-grid" style="margin-top:0.5rem;">
                                @csrf
                                <div class="form-row-2">
                                    <div class="field"><label>Total Paid</label><input type="number" step="0.01" min="0" name="paid_amount" value="{{ $row['balance'] > 0 ? $row['total'] : $b->paid_amount }}" required></div>
                                    <div class="field"><label>Mode</label>
                                        <select name="payment_mode">
                                            @foreach (['UPI', 'Cash', 'Bank Transfer', 'Other'] as $pm)
                                                <option value="{{ $pm }}" @selected($b->payment_mode === $pm)>{{ $pm }}</option>
                                            @endforeach
                                        </select>
                                    </div>
                                </div>
                                <div class="form-row-2">
                                    <div class="field"><label>Paid Date</label><input type="date" name="paid_date" value="{{ $b->paid_date?->toDateString() ?? now()->toDateString() }}"></div>
                                    <div class="field"><label>Note</label><input type="text" name="notes" value="{{ $b->notes }}" placeholder="Optional note"></div>
                                </div>
                                <button type="submit" class="btn btn-primary btn-sm">Save Payment</button>
                            </form>
                        </details>
                        <div class="card-actions">
                            <a href="{{ route('bills.whatsapp', $b) }}" class="btn btn-whatsapp btn-sm">WhatsApp</a>
                            <a href="{{ route('bills.pdf', $b) }}" class="btn btn-soft btn-sm">Download PDF</a>
                            <a href="{{ route('bills.edit', $b) }}" class="btn btn-sm">Edit</a>
                        </div>
                    </article>
                @elseif ($row['is_occupied'])
                    <article class="item-card status-unbilled">
                        <div class="item-top">
                            <div class="item-identity">
                                <div class="room-badge">{{ $row['room_number'] }}</div>
                                <div>
                                    <div class="item-title">{{ $row['tenant_name'] }} <span class="badge badge-unbilled">No Bill</span></div>
                                    <div class="item-meta">Base rent {{ $owner->formatMoney($row['base_rent']) }}</div>
                                </div>
                            </div>
                        </div>
                        <div class="card-actions">
                            <a href="{{ route('bills.create', ['room_id' => $row['room']->id, 'month' => $month]) }}" class="btn btn-primary btn-sm">+ Create Bill</a>
                            <a href="{{ route('rooms.renter.edit', $row['room']) }}" class="btn btn-sm">Renter Info</a>
                        </div>
                    </article>
                @else
                    <article class="item-card status-vacant">
                        <div class="item-top">
                            <div class="item-identity">
                                <div class="room-badge" style="background:var(--surface-alt);color:var(--muted);">{{ $row['room_number'] }}</div>
                                <div>
                                    <div class="item-title">Vacant Room <span class="badge badge-vacant">Vacant</span></div>
                                    <div class="item-meta">{{ $row['room']->type }} &bull; {{ $owner->formatMoney($row['base_rent']) }}/mo</div>
                                </div>
                            </div>
                        </div>
                        <div class="card-actions">
                            <a href="{{ route('rooms.renter.edit', $row['room']) }}" class="btn btn-soft btn-sm">+ Add Renter</a>
                        </div>
                    </article>
                @endif
            @endforeach
        @endif
    </div>
@endsection
