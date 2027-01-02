<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'user_id',
    'room_id',
    'name',
    'phone',
    'address',
    'move_in_date',
    'move_out_date',
    'deposit',
    'occupants',
    'id_proof_note',
    'emergency_contact',
    'aadhaar_front_path',
    'aadhaar_front_name',
    'aadhaar_front_mime',
    'aadhaar_back_path',
    'aadhaar_back_name',
    'aadhaar_back_mime',
])]
class Renter extends Model
{
    protected function casts(): array
    {
        return [
            'move_in_date' => 'date',
            'move_out_date' => 'date',
            'deposit' => 'decimal:2',
            'occupants' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }

    public function isActive(): bool
    {
        return $this->move_out_date === null;
    }

    public function hasAadhaar(): bool
    {
        return ! empty($this->aadhaar_front_path) || ! empty($this->aadhaar_back_path);
    }

    public function initials(): string
    {
        $parts = preg_split('/\s+/', trim($this->name ?: 'R')) ?: ['R'];

        return strtoupper(substr($parts[0] ?? 'R', 0, 1).substr($parts[1] ?? '', 0, 1));
    }
}
