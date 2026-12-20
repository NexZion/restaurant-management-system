<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class InventoryStock extends Model
{
    protected $fillable = [
        'branch_id',
        'raw_material_id',
        'quantity_on_hand',
        'reorder_level',
        'average_unit_cost',
    ];

    protected $casts = [
        'quantity_on_hand' => 'decimal:4',
        'reorder_level' => 'decimal:4',
        'average_unit_cost' => 'decimal:4',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function rawMaterial()
    {
        return $this->belongsTo(RawMaterial::class);
    }
}
