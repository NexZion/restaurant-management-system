<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('goods_received_notes', function (Blueprint $table) {
            $table->decimal('subtotal', 14, 2)->default(0)->after('supplier_invoice_number');
            $table->decimal('discount_amount', 14, 2)->default(0)->after('subtotal');
            $table->string('discount_type', 20)->default('amount')->after('discount_amount');
            $table->decimal('discount_value', 12, 4)->default(0)->after('discount_type');
            $table->decimal('tax_amount', 14, 2)->default(0)->after('discount_amount');
            $table->decimal('other_charges_amount', 14, 2)->default(0)->after('tax_amount');
        });
    }

    public function down(): void
    {
        Schema::table('goods_received_notes', function (Blueprint $table) {
            $table->dropColumn(['subtotal', 'discount_amount', 'discount_type', 'discount_value', 'tax_amount', 'other_charges_amount']);
        });
    }
};
