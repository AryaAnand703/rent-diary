<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bills', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('room_id')->constrained()->cascadeOnDelete();
            $table->foreignId('renter_id')->nullable()->constrained()->nullOnDelete();
            $table->string('room_number_snapshot', 40);
            $table->string('tenant_name_snapshot', 120);
            $table->string('tenant_phone_snapshot', 40)->nullable();
            $table->string('month', 7); // YYYY-MM
            $table->decimal('base_rent', 12, 2)->default(0);
            $table->decimal('prev_meter', 12, 2)->default(0);
            $table->decimal('curr_meter', 12, 2)->nullable();
            $table->decimal('elec_rate', 10, 2)->default(8);
            $table->decimal('elec_units', 12, 2)->default(0);
            $table->decimal('elec_amount', 12, 2)->default(0);
            $table->decimal('elec_amount_override', 12, 2)->nullable();
            $table->decimal('water_charge', 12, 2)->default(0);
            $table->string('other_label', 120)->nullable();
            $table->decimal('other_charge', 12, 2)->default(0);
            $table->decimal('prev_due', 12, 2)->default(0);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('total', 12, 2)->default(0);
            $table->decimal('paid_amount', 12, 2)->default(0);
            $table->decimal('balance', 12, 2)->default(0);
            $table->string('status', 20)->default('pending'); // paid | partial | pending
            $table->date('paid_date')->nullable();
            $table->string('payment_mode', 40)->default('Cash');
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['room_id', 'month']);
            $table->index(['user_id', 'month']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bills');
    }
};
