<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Customer;
use App\Models\Order;
use App\Models\RestaurantTable;
use App\Models\User;
use Illuminate\Database\Seeder;

class OrderSeeder extends Seeder
{
    public function run(): void
    {
        $branch = Branch::query()->orderBy('id')->first();
        $cashier = User::where('username', 'cashier')->first() ?? User::query()->first();
        $waiter = User::where('username', 'waiter')->first() ?? $cashier;
        if (!$branch || !$cashier) return;
        $tables = RestaurantTable::query()
            ->where('branch_id', $branch->id)
            ->orderBy('table_number')
            ->get();
        $customers = Customer::query()->orderBy('id')->get();
        $examples = [
            ['ORD-SEED-0001', 'dine_in', 'draft', 2, 0, 0],
            ['ORD-SEED-0002', 'dine_in', 'confirmed', 3, 5, 1],
            ['ORD-SEED-0003', 'dine_in', 'preparing', 2, 0, 2],
            ['ORD-SEED-0004', 'dine_in', 'ready', 4, 0, 3],
            ['ORD-SEED-0005', 'dine_in', 'served', 2, 1, 4],
            ['ORD-SEED-0006', 'takeaway', 'completed', null, 2, 0],
            ['ORD-SEED-0007', 'delivery', 'completed', null, 1, 1],
            ['ORD-SEED-0008', 'takeaway', 'cancelled', null, 0, 2],
            ['ORD-SEED-0009', 'dine_in', 'preparing', 2, 6, 2],
            ['ORD-SEED-0010', 'delivery', 'ready', null, null, 3],
            ['ORD-SEED-0011', 'bulk', 'confirmed', null, null, 2],
        ];
        foreach ($examples as $index => [$number, $type, $status, $seats, $tableIndex, $customerIndex]) {
            $table = $tableIndex !== null ? $tables->get($tableIndex) : null;
            $customer = $customers->get($customerIndex);
            $now = now()->subMinutes(10 * ($index + 1));
            $lifecycleIndex = array_search($status, ['confirmed', 'preparing', 'ready', 'served', 'completed'], true);
            Order::updateOrCreate(['order_number' => $number], [
                'branch_id' => $branch->id,
                'table_id' => $type === 'dine_in' ? $table?->id : null,
                'seat_count' => $type === 'dine_in' ? $seats : null,
                'customer_id' => $customer?->id,
                'created_by' => $waiter->id,
                'assigned_by' => $cashier->id,
                'order_type' => $type,
                'status' => $status,
                'payment_status' => 'unpaid',
                'subtotal' => 0,
                'discount_total' => 0,
                'tax_total' => 0,
                'service_charge_total' => 0,
                'grand_total' => 0,
                'paid_total' => 0,
                'balance_due' => 0,
                'customer_note' => $type === 'delivery' ? 'Deliver to the main entrance.' : null,
                'internal_note' => $status === 'cancelled' ? 'Sample cancellation for workflow coverage.' : null,
                'cancellation_reason' => $status === 'cancelled' ? 'Customer changed their mind.' : null,
                'ordered_at' => $now,
                'confirmed_at' => $lifecycleIndex !== false ? $now->copy()->addMinute() : null,
                'preparing_at' => $lifecycleIndex !== false && $lifecycleIndex >= 1 ? $now->copy()->addMinutes(2) : null,
                'ready_at' => $lifecycleIndex !== false && $lifecycleIndex >= 2 ? $now->copy()->addMinutes(3) : null,
                'served_at' => $lifecycleIndex !== false && $lifecycleIndex >= 3 ? $now->copy()->addMinutes(4) : null,
                'completed_at' => $status === 'completed' ? $now->copy()->addMinutes(5) : null,
                'cancelled_at' => $status === 'cancelled' ? $now : null,
            ]);
        }
    }
}
