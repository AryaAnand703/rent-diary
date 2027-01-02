<?php

namespace App\Http\Controllers;

use App\Models\Renter;
use App\Models\Room;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class RenterController extends Controller
{
    public function index(Request $request): View
    {
        $owner = Auth::user();
        $filter = (string) $request->query('filter', 'active');
        $search = trim((string) $request->query('q', ''));

        $query = $owner->renters()->with('room')->orderByRaw('move_out_date IS NULL DESC')->orderByDesc('move_in_date');
        $all = $query->get();

        $pendingByRoom = $owner->bills()->where('balance', '>', 0)->get()
            ->groupBy('room_id')
            ->map(fn ($bills) => (float) $bills->sum('balance'));

        $activeCount = $all->filter(fn ($r) => $r->isActive())->count();
        $pastCount = $all->count() - $activeCount;

        $filtered = $all->filter(function (Renter $r) use ($filter, $search, $pendingByRoom) {
            if ($filter === 'active' && ! $r->isActive()) {
                return false;
            }
            if ($filter === 'aadhaar' && ! $r->hasAadhaar()) {
                return false;
            }
            if ($filter === 'due' && (! $r->isActive() || ($pendingByRoom->get($r->room_id, 0) <= 0))) {
                return false;
            }
            if ($search !== '') {
                $needle = strtolower($search);
                $hay = strtolower($r->name.' '.$r->phone.' '.$r->address.' '.($r->room?->number ?? ''));

                return str_contains($hay, $needle);
            }

            return true;
        })->values();

        return view('renters.index', [
            'owner' => $owner,
            'renters' => $filtered,
            'pendingByRoom' => $pendingByRoom,
            'activeCount' => $activeCount,
            'pastCount' => $pastCount,
            'filter' => $filter,
            'search' => $search,
        ]);
    }

    public function show(Renter $renter): View
    {
        $owner = Auth::user();
        abort_unless($renter->user_id === $owner->id, 403);
        $renter->load('room');
        $bills = $renter->room ? $renter->room->bills()->orderByDesc('month')->limit(18)->get() : collect();
        $pendingTotal = $renter->isActive() ? (float) $bills->sum('balance') : 0.0;

        return view('renters.show', [
            'owner' => $owner,
            'renter' => $renter,
            'bills' => $bills,
            'pendingTotal' => $pendingTotal,
        ]);
    }

    public function editForRoom(Room $room): View
    {
        $owner = Auth::user();
        abort_unless($room->user_id === $owner->id, 403);
        $renter = $room->activeRenter;
        $history = $room->renters()->whereNotNull('move_out_date')->get();

        return view('renters.form', [
            'owner' => $owner,
            'room' => $room,
            'renter' => $renter,
            'history' => $history,
        ]);
    }

    public function saveForRoom(Request $request, Room $room): RedirectResponse
    {
        $owner = Auth::user();
        abort_unless($room->user_id === $owner->id, 403);

        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:1000'],
            'move_in_date' => ['nullable', 'date'],
            'deposit' => ['nullable', 'numeric', 'min:0'],
            'occupants' => ['nullable', 'integer', 'min:1', 'max:50'],
            'id_proof_note' => ['nullable', 'string', 'max:160'],
            'emergency_contact' => ['nullable', 'string', 'max:40'],
            'aadhaar_front' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
            'aadhaar_back' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
        ]);

        $renter = $room->activeRenter ?? new Renter([
            'user_id' => $owner->id,
            'room_id' => $room->id,
        ]);

        $renter->fill([
            'name' => trim($data['name']),
            'phone' => trim($data['phone'] ?? ''),
            'address' => trim($data['address'] ?? ''),
            'move_in_date' => $data['move_in_date'] ?? now()->toDateString(),
            'deposit' => $data['deposit'] ?? 0,
            'occupants' => $data['occupants'] ?? 1,
            'id_proof_note' => trim($data['id_proof_note'] ?? ''),
            'emergency_contact' => trim($data['emergency_contact'] ?? ''),
        ]);

        foreach (['front', 'back'] as $side) {
            $pathCol = "aadhaar_{$side}_path";
            $nameCol = "aadhaar_{$side}_name";
            $mimeCol = "aadhaar_{$side}_mime";

            if ($request->boolean("remove_aadhaar_{$side}")) {
                if ($renter->{$pathCol}) {
                    Storage::disk('local')->delete($renter->{$pathCol});
                }
                $renter->{$pathCol} = null;
                $renter->{$nameCol} = null;
                $renter->{$mimeCol} = null;
            }

            if ($request->hasFile("aadhaar_{$side}")) {
                if ($renter->{$pathCol}) {
                    Storage::disk('local')->delete($renter->{$pathCol});
                }
                $file = $request->file("aadhaar_{$side}");
                $storedPath = $file->store("aadhaar/{$owner->id}", 'local');
                $renter->{$pathCol} = $storedPath;
                $renter->{$nameCol} = $file->getClientOriginalName();
                $renter->{$mimeCol} = $file->getMimeType();
            }
        }

        $renter->save();

        return redirect()->route('renters.show', $renter)->with('status', 'Renter details & Aadhaar saved!');
    }

    public function moveOut(Room $room): RedirectResponse
    {
        $owner = Auth::user();
        abort_unless($room->user_id === $owner->id, 403);
        $renter = $room->activeRenter;
        if ($renter) {
            $renter->update(['move_out_date' => now()->toDateString()]);
        }

        return redirect()->route('rooms.index')->with('status', "Room {$room->number} is now vacant.");
    }

    public function aadhaar(Renter $renter, string $side, Request $request): StreamedResponse
    {
        $owner = Auth::user();
        abort_unless($renter->user_id === $owner->id, 403);
        abort_unless(in_array($side, ['front', 'back'], true), 404);

        $path = $renter->{"aadhaar_{$side}_path"};
        $name = $renter->{"aadhaar_{$side}_name"} ?: "aadhaar-{$side}";
        $mime = $renter->{"aadhaar_{$side}_mime"} ?: 'application/octet-stream';
        abort_unless($path && Storage::disk('local')->exists($path), 404);

        if ($request->boolean('download')) {
            return Storage::disk('local')->download($path, $name, ['Content-Type' => $mime]);
        }

        return Storage::disk('local')->response($path, $name, ['Content-Type' => $mime]);
    }
}
