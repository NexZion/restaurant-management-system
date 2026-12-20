<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class GoodsReceivedNote extends Model
{
    protected $fillable = [
        'grn_number',
        'branch_id',
        'supplier_id',
        'received_by',
        'received_at',
        'supplier_invoice_number',
        'subtotal',
        'discount_amount',
        'discount_type',
        'discount_value',
        'tax_amount',
        'other_charges_amount',
        'total_cost',
        'notes',
    ];

    protected $casts = [
        'received_at' => 'datetime',
        'subtotal' => 'decimal:2',
        'discount_amount' => 'decimal:2',
        'discount_value' => 'decimal:4',
        'tax_amount' => 'decimal:2',
        'other_charges_amount' => 'decimal:2',
        'total_cost' => 'decimal:2',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function supplier()
    {
        return $this->belongsTo(Supplier::class);
    }

    public function items()
    {
        return $this->hasMany(GoodsReceivedNoteItem::class);
    }
}
