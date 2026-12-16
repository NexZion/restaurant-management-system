<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('order_restaurant_table', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->foreignId('restaurant_table_id')->constrained('restaurant_tables')->cascadeOnDelete();
            $table->unsignedInteger('seat_count')->default(0);
            $table->timestamps();
            $table->unique(['order_id', 'restaurant_table_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('order_restaurant_table');
    }
};
