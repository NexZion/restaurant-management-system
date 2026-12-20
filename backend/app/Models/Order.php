<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Order extends Model
{
    use HasFactory;

    public const TABLE_OCCUPYING_STATUSES = [
        'confirmed',
        'preparing',
        'ready',
        'served',
        'out_for_delivery',
        'delivered',
    ];

    protected $fillable = [

        'branch_id',
        'order_number',
        'table_id',
        'seat_count',
        'customer_id',
        'delivery_name', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city', 'delivery_district', 'delivery_postal_code', 'delivery_phone',
        'billing_name', 'billing_address_line1', 'billing_address_line2', 'billing_city', 'billing_district', 'billing_postal_code', 'billing_phone',
        'created_by',
        'assigned_by',
        'order_type',
        'order_source',
        'status',
        'payment_status',
        'subtotal',
        'discount_total',
        'tax_total',
        'service_charge_total',
        'grand_total',
        'paid_total',
        'balance_due',
        'customer_note',
        'internal_note',
        'ordered_at',
        'confirmed_at',
        'preparing_at',
        'ready_at',
        'served_at',
        'out_for_delivery_at',
        'delivered_at',
        'completed_at',
        'cancelled_at',
        'cancellation_reason',
    ];

    protected $casts = [
        'ordered_at' => 'datetime',
        'confirmed_at' => 'datetime',
        'preparing_at' => 'datetime',
        'ready_at' => 'datetime',
        'served_at' => 'datetime',
        'out_for_delivery_at' => 'datetime',
        'delivered_at' => 'datetime',
        'completed_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class);
    }

    public function table()
    {
        return $this->belongsTo(
            RestaurantTable::class,
            'table_id'
        );
    }

    public function tables()
    {
        return $this->belongsToMany(RestaurantTable::class, 'order_restaurant_table')
            ->withPivot('seat_count')->withTimestamps();
    }

    public function customer()
    {
        return $this->belongsTo(Customer::class);
    }

    public function creator()
    {
        return $this->belongsTo(
            User::class,
            'created_by'
        );
    }

    public function assignedBy()
    {
        return $this->belongsTo(
            User::class,
            'assigned_by'
        );
    }

    public function items()
    {
        return $this->hasMany(OrderItem::class);
    }

    public function payments()
    {
        return $this->hasMany(OrderPayment::class);
    }
}
