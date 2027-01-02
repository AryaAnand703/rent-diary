<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

#[Fillable([
    'user_id',
    'number',
    'floor',
    'type',
    'base_rent',
    'elec_rate',
    'water_charge',
    'last_meter_reading',
    'notes',
])]
class Room extends Model
{
    protected function casts(): array
    {
        return [
            'base_rent' => 'decimal:2',
            'elec_rate' => 'decimal:2',
            'water_charge' => 'decimal:2',
            'last_meter_reading' => 'decimal:2',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function renters(): HasMany
    {
        return $this->hasMany(Renter::class)->orderByDesc('move_in_date')->orderByDesc('id');
    }

    public function activeRenter(): HasOne
    {
        return $this->hasOne(Renter::class)->whereNull('move_out_date')->latestOfMany();
    }

    public function bills(): HasMany
    {
        return $this->hasMany(Bill::class)->orderByDesc('month');
    }

    public function carryForwardForMonth(string $month): array
    {
        $latest = $this->bills()->where('month', '<', $month)->orderByDesc('month')->first();
        if (! $latest) {
            return [
                'prev_meter' => (float) $this->last_meter_reading,
                'prev_due' => 0.0,
            ];
        }

        return [
            'prev_meter' => $latest->curr_meter !== null && (float) $latest->curr_meter > 0
                ? (float) $latest->curr_meter
                : (float) $this->last_meter_reading,
            'prev_due' => max(0.0, (float) $latest->balance),
        ];
    }
}
