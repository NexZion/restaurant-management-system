<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dateTime('out_for_delivery_at')->nullable()->after('served_at');
            $table->dateTime('delivered_at')->nullable()->after('out_for_delivery_at');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['out_for_delivery_at', 'delivered_at']);
        });
    }
};
