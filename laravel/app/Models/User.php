<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

#[Fillable([
    'name',
    'email',
    'password',
    'property_name',
    'owner_phone',
    'property_address',
    'upi_id',
    'payment_note',
    'currency',
    'country_code',
    'default_elec_rate',
    'default_water_charge',
    'recovery_pin_hash',
    'auto_email_report',
    'last_emailed_report_month',
])]
#[Hidden(['password', 'remember_token', 'recovery_pin_hash'])]
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable;

    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'default_elec_rate' => 'decimal:2',
            'default_water_charge' => 'decimal:2',
            'auto_email_report' => 'boolean',
        ];
    }

    public function rooms(): HasMany
    {
        return $this->hasMany(Room::class);
    }

    public function renters(): HasMany
    {
        return $this->hasMany(Renter::class);
    }

    public function bills(): HasMany
    {
        return $this->hasMany(Bill::class);
    }

    public function formatMoney(float|int|string|null $amount): string
    {
        $val = round((float) ($amount ?? 0), 2);
        $currency = $this->currency ?: '₹';
        $decimals = fmod(abs($val), 1.0) == 0.0 ? 0 : 2;

        return ($val < 0 ? '-' : '').$currency.number_format(abs($val), $decimals);
    }

    public function formatWhatsAppPhone(?string $rawPhone): string
    {
        $digits = preg_replace('/\D+/', '', (string) ($rawPhone ?? ''));
        if ($digits === '') {
            return '';
        }
        if (str_starts_with($digits, '00')) {
            $digits = substr($digits, 2);
        }
        if (strlen($digits) === 11 && str_starts_with($digits, '0')) {
            $digits = substr($digits, 1);
        }
        $cc = preg_replace('/\D+/', '', (string) ($this->country_code ?: '91'));
        if (strlen($digits) === 10 && $cc !== '') {
            $digits = $cc.$digits;
        }

        return $digits;
    }

    public function initials(): string
    {
        $parts = preg_split('/\s+/', trim($this->name ?: $this->property_name ?: 'R')) ?: ['R'];

        return strtoupper(substr($parts[0] ?? 'R', 0, 1).substr($parts[1] ?? '', 0, 1));
    }
}
