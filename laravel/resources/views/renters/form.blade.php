@extends('layouts.app')
@section('title', 'Renter Form')

@section('content')
    <div class="section-header">
        <h2 class="section-title">{{ $renter ? 'Edit Renter' : 'Add Renter' }} — Room {{ $room->number }}</h2>
        <a href="{{ route('rooms.index') }}" class="btn btn-sm">&larr; Rooms</a>
    </div>

    <div class="card">
        <form method="POST" action="{{ route('rooms.renter.save', $room) }}" enctype="multipart/form-data" class="form-grid">
            @csrf
            <div class="info-box"><strong>Room {{ $room->number }}</strong> &bull; {{ $room->type }} &bull; Base Rent {{ $owner->formatMoney($room->base_rent) }}</div>
            <div class="field"><label>Renter Full Name *</label><input type="text" name="name" value="{{ old('name', $renter?->name) }}" required></div>
            <div class="form-row-2">
                <div class="field"><label>WhatsApp Phone No.</label><input type="tel" name="phone" value="{{ old('phone', $renter?->phone) }}" placeholder="9876543210"></div>
                <div class="field"><label>Move-in Date</label><input type="date" name="move_in_date" value="{{ old('move_in_date', $renter?->move_in_date?->toDateString() ?? now()->toDateString()) }}"></div>
            </div>
            <div class="form-row-2">
                <div class="field"><label>Security Deposit</label><input type="number" step="0.01" min="0" name="deposit" value="{{ old('deposit', $renter?->deposit ?? 0) }}"></div>
                <div class="field"><label>No. of People</label><input type="number" min="1" name="occupants" value="{{ old('occupants', $renter?->occupants ?? 1) }}"></div>
            </div>
            <div class="field"><label>Permanent Address</label><textarea name="address" placeholder="House no., street, city, state, PIN">{{ old('address', $renter?->address) }}</textarea></div>
            <div class="form-row-2">
                <div class="field"><label>Aadhaar / ID Note</label><input type="text" name="id_proof_note" value="{{ old('id_proof_note', $renter?->id_proof_note) }}" placeholder="e.g. Aadhaar ending 4821"></div>
                <div class="field"><label>Emergency Contact</label><input type="tel" name="emergency_contact" value="{{ old('emergency_contact', $renter?->emergency_contact) }}"></div>
            </div>

            <div class="doc-grid">
                <div class="doc-card">
                    <label style="font-weight:700;font-size:0.84rem;">Aadhaar Front (JPG/PNG/PDF)</label>
                    @if ($renter?->aadhaar_front_path)
                        <div class="hint">Current: {{ $renter->aadhaar_front_name }}</div>
                        <label style="font-size:0.78rem;"><input type="checkbox" name="remove_aadhaar_front" value="1"> Remove current file</label>
                    @endif
                    <input type="file" name="aadhaar_front" accept="image/*,application/pdf">
                </div>
                <div class="doc-card">
                    <label style="font-weight:700;font-size:0.84rem;">Aadhaar Back (opt.)</label>
                    @if ($renter?->aadhaar_back_path)
                        <div class="hint">Current: {{ $renter->aadhaar_back_name }}</div>
                        <label style="font-size:0.78rem;"><input type="checkbox" name="remove_aadhaar_back" value="1"> Remove current file</label>
                    @endif
                    <input type="file" name="aadhaar_back" accept="image/*,application/pdf">
                </div>
            </div>

            <button type="submit" class="btn btn-primary">Save Renter &amp; Aadhaar</button>
        </form>

        @if ($renter)
            <form method="POST" action="{{ route('rooms.moveout', $room) }}" style="margin-top:0.75rem;" onsubmit="return confirm('Move out {{ $renter->name }}? History will be kept.');">
                @csrf
                <button type="submit" class="btn btn-danger btn-sm">Move Out Renter</button>
            </form>
        @endif
    </div>

    @if ($history->isNotEmpty())
        <div class="card">
            <h3 class="section-title" style="margin-bottom:0.45rem;">Previous Renters</h3>
            <div class="detail-list">
                @foreach ($history as $past)
                    <div class="detail-row">
                        <div>
                            <strong>{{ $past->name }}</strong>
                            <div class="hint">{{ $past->move_in_date?->format('d M Y') }} &rarr; {{ $past->move_out_date?->format('d M Y') }}</div>
                        </div>
                        <a href="{{ route('renters.show', $past) }}" class="btn btn-sm">Details</a>
                    </div>
                @endforeach
            </div>
        </div>
    @endif
@endsection
