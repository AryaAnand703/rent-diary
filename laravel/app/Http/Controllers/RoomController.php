<?php

namespace App\Http\Controllers;

use App\Models\Room;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Storage;
use Illuminate\View\View;

class RoomController extends Controller
{
    public function index(Request $request): View
    {
        $owner = Auth::user();
        $filter = (string) $request->query('filter', 'all');
        $search = trim((string) $request->query('q', ''));

        $rooms = $owner->rooms()->with(['activeRenter', 'renters'])->get()
            ->sortBy(fn ($r) => $r->number, SORT_NATURAL | SORT_FLAG_CASE)
            ->values();

        $occupiedCount = $rooms->filter(fn ($r) => $r->activeRenter !== null)->count();

        $filtered = $rooms->filter(function ($room) use ($filter, $search) {
            if ($filter === 'occupied' && ! $room->activeRenter) {
                return false;
            }
            if ($filter === 'vacant' && $room->activeRenter) {
                return false;
            }
            if ($search !== '') {
                $needle = strtolower($search);
                $hay = strtolower($room->number.' '.$room->type.' '.($room->activeRenter?->name ?? '').' '.($room->activeRenter?->phone ?? ''));

                return str_contains($hay, $needle);
            }

            return true;
        })->values();

        return view('rooms.index', [
            'owner' => $owner,
            'rooms' => $filtered,
            'totalRooms' => $rooms->count(),
            'occupiedCount' => $occupiedCount,
            'vacantCount' => $rooms->count() - $occupiedCount,
            'filter' => $filter,
            'search' => $search,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $owner = Auth::user();
        $data = $request->validate([
            'number' => ['required', 'string', 'max:40'],
            'floor' => ['nullable', 'string', 'max:60'],
            'type' => ['required', 'string', 'max:60'],
            'base_rent' => ['required', 'numeric', 'min:0'],
            'elec_rate' => ['nullable', 'numeric', 'min:0'],
            'water_charge' => ['nullable', 'numeric', 'min:0'],
            'last_meter_reading' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $owner->rooms()->create([
            'number' => trim($data['number']),
            'floor' => trim($data['floor'] ?? ''),
            'type' => $data['type'],
            'base_rent' => $data['base_rent'],
            'elec_rate' => $data['elec_rate'] ?? $owner->default_elec_rate,
            'water_charge' => $data['water_charge'] ?? $owner->default_water_charge,
            'last_meter_reading' => $data['last_meter_reading'] ?? 0,
            'notes' => trim($data['notes'] ?? ''),
        ]);

        return redirect()->route('rooms.index')->with('status', "Room {$data['number']} added!");
    }

    public function update(Request $request, Room $room): RedirectResponse
    {
        $owner = Auth::user();
        abort_unless($room->user_id === $owner->id, 403);
        $data = $request->validate([
            'number' => ['required', 'string', 'max:40'],
            'floor' => ['nullable', 'string', 'max:60'],
            'type' => ['required', 'string', 'max:60'],
            'base_rent' => ['required', 'numeric', 'min:0'],
            'elec_rate' => ['nullable', 'numeric', 'min:0'],
            'water_charge' => ['nullable', 'numeric', 'min:0'],
            'last_meter_reading' => ['nullable', 'numeric', 'min:0'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $room->update([
            'number' => trim($data['number']),
            'floor' => trim($data['floor'] ?? ''),
            'type' => $data['type'],
            'base_rent' => $data['base_rent'],
            'elec_rate' => $data['elec_rate'] ?? 0,
            'water_charge' => $data['water_charge'] ?? 0,
            'last_meter_reading' => $data['last_meter_reading'] ?? 0,
            'notes' => trim($data['notes'] ?? ''),
        ]);

        return redirect()->route('rooms.index')->with('status', "Room {$room->number} updated.");
    }

    public function destroy(Room $room): RedirectResponse
    {
        $owner = Auth::user();
        abort_unless($room->user_id === $owner->id, 403);
        foreach ($room->renters as $renter) {
            if ($renter->aadhaar_front_path) {
                Storage::disk('local')->delete($renter->aadhaar_front_path);
            }
            if ($renter->aadhaar_back_path) {
                Storage::disk('local')->delete($renter->aadhaar_back_path);
            }
        }
        $num = $room->number;
        $room->delete();

        return redirect()->route('rooms.index')->with('status', "Room {$num} deleted.");
    }
}
