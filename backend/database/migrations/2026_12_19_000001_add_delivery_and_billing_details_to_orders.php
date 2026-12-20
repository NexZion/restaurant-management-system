<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            foreach (['delivery', 'billing'] as $prefix) {
                $table->string("{$prefix}_name")->nullable();
                $table->string("{$prefix}_address_line1")->nullable();
                $table->string("{$prefix}_address_line2")->nullable();
                $table->string("{$prefix}_city", 100)->nullable();
                $table->string("{$prefix}_district", 100)->nullable();
                $table->string("{$prefix}_postal_code", 20)->nullable();
                $table->string("{$prefix}_phone", 30)->nullable();
            }
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            foreach (['delivery', 'billing'] as $prefix) {
                $table->dropColumn([
                    "{$prefix}_name", "{$prefix}_address_line1", "{$prefix}_address_line2",
                    "{$prefix}_city", "{$prefix}_district", "{$prefix}_postal_code", "{$prefix}_phone",
                ]);
            }
        });
    }
};
