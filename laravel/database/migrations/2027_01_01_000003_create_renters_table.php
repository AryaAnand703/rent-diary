<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('renters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('room_id')->constrained()->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('phone', 40)->nullable();
            $table->text('address')->nullable();
            $table->date('move_in_date')->nullable();
            $table->date('move_out_date')->nullable();
            $table->decimal('deposit', 12, 2)->default(0);
            $table->unsignedInteger('occupants')->default(1);
            $table->string('id_proof_note', 160)->nullable();
            $table->string('emergency_contact', 40)->nullable();
            $table->string('aadhaar_front_path')->nullable();
            $table->string('aadhaar_front_name')->nullable();
            $table->string('aadhaar_front_mime', 80)->nullable();
            $table->string('aadhaar_back_path')->nullable();
            $table->string('aadhaar_back_name')->nullable();
            $table->string('aadhaar_back_mime', 80)->nullable();
            $table->timestamps();

            $table->index(['user_id', 'move_out_date']);
            $table->index(['room_id', 'move_out_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('renters');
    }
};
