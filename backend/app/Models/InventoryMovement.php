<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class InventoryMovement extends Model
{
    protected $fillable = [
        'branch_id',
        'raw_material_id',
        'created_by',
        'movement_type',
        'quantity_delta',
        'unit_cost',
        'reference_type',
        'reference_id',
        'notes',
    ];

    protected $casts = [
        'quantity_delta' => 'decimal:4',
        'unit_cost' => 'decimal:4',
    ];
}
