<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Factories\HasFactory;

class RestaurantTable extends Model
{
    use SoftDeletes,hasFactory; 

    protected $fillable = [
        'branch_id',
        'table_number',
        'capacity',
        'table_type',
        'section',
        'status'
    ];

    public function orders()
    {
        return $this->hasMany(Order::class, 'table_id');
    }

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function assignedOrders()
    {
        return $this->belongsToMany(Order::class, 'order_restaurant_table')
            ->withPivot('seat_count')->withTimestamps();
    }
}
