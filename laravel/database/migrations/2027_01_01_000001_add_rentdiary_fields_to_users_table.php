<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('property_name')->default('My Rent Diary')->after('email');
            $table->string('owner_phone', 40)->nullable()->after('property_name');
            $table->text('property_address')->nullable()->after('owner_phone');
            $table->string('upi_id', 120)->nullable()->after('property_address');
            $table->string('payment_note', 255)->default('Please pay by the 5th of every month.')->after('upi_id');
            $table->string('currency', 8)->default('₹')->after('payment_note');
            $table->string('country_code', 6)->default('91')->after('currency');
            $table->decimal('default_elec_rate', 10, 2)->default(8)->after('country_code');
            $table->decimal('default_water_charge', 10, 2)->default(0)->after('default_elec_rate');
            $table->string('recovery_pin_hash')->nullable()->after('password');
            $table->boolean('auto_email_report')->default(true)->after('default_water_charge');
            $table->string('last_emailed_report_month', 7)->nullable()->after('auto_email_report');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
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
            ]);
        });
    }
};
