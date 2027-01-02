<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rooms', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('number', 40);
            $table->string('floor', 60)->nullable();
            $table->string('type', 60)->default('Single Room');
            $table->decimal('base_rent', 12, 2)->default(0);
            $table->decimal('elec_rate', 10, 2)->default(8);
            $table->decimal('water_charge', 10, 2)->default(0);
            $table->decimal('last_meter_reading', 12, 2)->default(0);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'number']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rooms');
    }
};
