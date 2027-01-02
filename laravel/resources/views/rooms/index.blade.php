@extends('layouts.app')
@section('title', 'Rooms')

@section('content')
    <div class="section-header">
        <div>
            <h2 class="section-title">Rooms</h2>
            <div class="hint">{{ $totalRooms }} total &bull; {{ $occupiedCount }} occupied &bull; {{ $vacantCount }} vacant</div>
        </div>
    </div>

    <div class="card">
        <details {{ $totalRooms === 0 ? 'open' : '' }}>
            <summary>+ Add New Room</summary>
            <form method="POST" action="{{ route('rooms.store') }}" class="form-grid" style="margin-top:0.65rem;">
                @csrf
                <div class="form-row-2">
                    <div class="field"><label>Room No. / Name *</label><input type="text" name="number" placeholder="e.g. 101" required></div>
                    <div class="field"><label>Floor</label><input type="text" name="floor" placeholder="Ground, 1st"></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Type</label>
                        <select name="type">
                            @foreach (['Single Room', '1RK', '1BHK', '2BHK', 'Shop', 'Other'] as $t)
                                <option value="{{ $t }}">{{ $t }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div class="field"><label>Monthly Rent *</label><input type="number" step="0.01" min="0" name="base_rent" placeholder="5000" required></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Electricity / Unit</label><input type="number" step="0.01" min="0" name="elec_rate" value="{{ $owner->default_elec_rate }}"></div>
                    <div class="field"><label>Water / Maint.</label><input type="number" step="0.01" min="0" name="water_charge" value="{{ $owner->default_water_charge }}"></div>
                </div>
                <div class="form-row-2">
                    <div class="field"><label>Current Meter Reading</label><input type="number" step="0.01" min="0" name="last_meter_reading" value="0"></div>
                    <div class="field"><label>Notes</label><input type="text" name="notes" placeholder="Optional"></div>
                </div>
                <button type="submit" class="btn btn-primary">Save Room</button>
            </form>
        </details>
    </div>

    <form method="GET" action="{{ route('rooms.index') }}" class="search-row">
        <input type="hidden" name="filter" value="{{ $filter }}">
        <input type="search" name="q" value="{{ $search }}" class="search-input" placeholder="Search room, renter or phone…">
        <button type="submit" class="btn btn-soft">Search</button>
    </form>

    <div class="chip-row">
        @foreach (['all' => 'All', 'occupied' => 'Occupied', 'vacant' => 'Vacant'] as $k => $lbl)
            <a href="{{ route('rooms.index', ['filter' => $k, 'q' => $search]) }}" class="chip {{ $filter === $k ? 'active' : '' }}">{{ $lbl }}</a>
        @endforeach
    </div>

    <div class="card-list">
        @forelse ($rooms as $room)
            @php $t = $room->activeRenter; @endphp
            <article class="item-card {{ $t ? 'status-paid' : 'status-vacant' }}">
                <div class="item-top">
                    <div class="item-identity">
                        <div class="room-badge" @if(!$t) style="background:var(--surface-alt);color:var(--muted);" @endif>{{ $room->number }}</div>
                        <div>
                            <div class="item-title">
                                <span>{{ $t ? $t->name : 'Vacant' }}</span>
                                <span class="badge {{ $t ? 'badge-paid' : 'badge-vacant' }}">{{ $t ? 'Occupied' : 'Vacant' }}</span>
                                @if ($t?->hasAadhaar()) <span class="badge badge-paid">Aadhaar</span> @endif
                            </div>
                            <div class="item-meta">{{ $room->type }} {{ $room->floor ? '• '.$room->floor : '' }} &bull; Elec {{ $owner->currency }}{{ $room->elec_rate }}/u &bull; Meter {{ $room->last_meter_reading }}</div>
                        </div>
                    </div>
                    <div class="item-amount-block">
                        <div class="item-amount tabular">{{ $owner->formatMoney($room->base_rent) }}</div>
                        <div class="item-sub">per month</div>
                    </div>
                </div>

                @if ($t)
                    <div class="breakdown">
                        <span>Phone: <strong>{{ $t->phone ?: '—' }}</strong></span>
                        <span>Since: <strong>{{ $t->move_in_date?->format('d M Y') ?? '—' }}</strong></span>
                        <span>Deposit: <strong>{{ $owner->formatMoney($t->deposit) }}</strong></span>
                        @if ($t->address) <span>Address: <strong>{{ $t->address }}</strong></span> @endif
                    </div>
                @endif

                <details>
                    <summary>Edit Room {{ $room->number }}</summary>
                    <form method="POST" action="{{ route('rooms.update', $room) }}" class="form-grid" style="margin-top:0.5rem;">
                        @csrf @method('PUT')
                        <div class="form-row-2">
                            <div class="field"><label>Room No.</label><input type="text" name="number" value="{{ $room->number }}" required></div>
                            <div class="field"><label>Floor</label><input type="text" name="floor" value="{{ $room->floor }}"></div>
                        </div>
                        <div class="form-row-2">
                            <div class="field"><label>Type</label>
                                <select name="type">
                                    @foreach (['Single Room', '1RK', '1BHK', '2BHK', 'Shop', 'Other'] as $tp)
                                        <option value="{{ $tp }}" @selected($room->type === $tp)>{{ $tp }}</option>
                                    @endforeach
                                </select>
                            </div>
                            <div class="field"><label>Rent</label><input type="number" step="0.01" name="base_rent" value="{{ $room->base_rent }}" required></div>
                        </div>
                        <div class="form-row-2">
                            <div class="field"><label>Elec Rate</label><input type="number" step="0.01" name="elec_rate" value="{{ $room->elec_rate }}"></div>
                            <div class="field"><label>Water/Maint.</label><input type="number" step="0.01" name="water_charge" value="{{ $room->water_charge }}"></div>
                        </div>
                        <div class="form-row-2">
                            <div class="field"><label>Meter Reading</label><input type="number" step="0.01" name="last_meter_reading" value="{{ $room->last_meter_reading }}"></div>
                            <div class="field"><label>Notes</label><input type="text" name="notes" value="{{ $room->notes }}"></div>
                        </div>
                        <button type="submit" class="btn btn-primary btn-sm">Update Room</button>
                    </form>
                </details>

                <div class="card-actions">
                    <a href="{{ route('rooms.renter.edit', $room) }}" class="btn btn-sm {{ $t ? 'btn-soft' : 'btn-primary' }}">{{ $t ? 'Edit Renter' : '+ Add Renter' }}</a>
                    @if ($t)
                        <a href="{{ route('renters.show', $t) }}" class="btn btn-sm">Details</a>
                        <a href="{{ route('bills.create', ['room_id' => $room->id]) }}" class="btn btn-primary btn-sm">Bill</a>
                    @endif
                    <form method="POST" action="{{ route('rooms.destroy', $room) }}" onsubmit="return confirm('Delete Room {{ $room->number }} and all its bills?');">
                        @csrf @method('DELETE')
                        <button type="submit" class="btn btn-danger btn-sm">Delete</button>
                    </form>
                </div>
            </article>
        @empty
            <div class="empty-state"><h3>No rooms found</h3><p>Add your first room above.</p></div>
        @endforelse
    </div>
@endsection
