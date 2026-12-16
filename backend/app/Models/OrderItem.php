<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class OrderItem extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [

        'order_id',
        'kot_batch',
        'menu_item_id',
        'quantity',
        'unit_price',
        'discount',
        'total_price',
        'notes',
        'status',
        'variant_options',
    ];

    protected $casts = ['variant_options' => 'array'];

    public function order()
    {
        return $this->belongsTo(Order::class);
    }

    public function menuItem()
    {
        return $this->belongsTo(MenuItem::class);
    }
}
