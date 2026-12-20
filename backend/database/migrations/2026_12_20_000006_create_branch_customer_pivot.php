<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branch_customer', function (Blueprint $table) {
            $table->foreignId('branch_id')->constrained()->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->primary(['branch_id', 'customer_id']);
        });

        DB::table('orders')->select(['branch_id', 'customer_id'])->whereNotNull('branch_id')->whereNotNull('customer_id')->distinct()->orderBy('branch_id')->orderBy('customer_id')->get()->each(function ($row) {
            DB::table('branch_customer')->insertOrIgnore([
                'branch_id' => $row->branch_id,
                'customer_id' => $row->customer_id,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('branch_customer');
    }
};
