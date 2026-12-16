<?php

namespace Database\Seeders;

use App\Models\MenuItem;
use App\Models\Order;
use App\Models\OrderItem;
use Illuminate\Database\Seeder;

class OrderItemSeeder extends Seeder
{
    public function run(): void
    {
        $items = MenuItem::with(['variantOptions.variant'])
            ->whereIn('sku', [
                'SKU-CHICKEN-KOTTU', 'SKU-CHEESE-KOTTU', 'SKU-SEAFOOD-KOTTU',
                'SKU-CHICKEN-FRIED-RICE', 'SKU-SEAFOOD-FRIED-RICE', 'SKU-EGG-FRIED-RICE',
                'SKU-CHICKEN-NOODLES', 'SKU-VEGETABLE-NOODLES', 'SKU-FISH-BUN',
                'SKU-CHICKEN-BUN', 'SKU-EGG-BUN', 'SKU-CHOC-MILKSHAKE',
                'SKU-STRAWBERRY-MILKSHAKE', 'SKU-VANILLA-MILKSHAKE', 'SKU-VEGETABLE-ROLL',
                'SKU-CHICKEN-RICE-CURRY', 'SKU-WATTALAPPAM',
            ])
            ->orderBy('sku')
            ->get();
        if ($items->isEmpty()) return;

        $seedOrders = Order::query()
            ->whereIn('order_number', [
                'ORD-SEED-0001', 'ORD-SEED-0002', 'ORD-SEED-0003', 'ORD-SEED-0004',
                'ORD-SEED-0005', 'ORD-SEED-0006', 'ORD-SEED-0007', 'ORD-SEED-0008',
                'ORD-SEED-0009', 'ORD-SEED-0010', 'ORD-SEED-0011',
            ])
            ->orderBy('order_number')
            ->get();

        foreach ($seedOrders as $orderIndex => $order) {
            if ($order->items()->exists()) $order->items()->forceDelete();
            $item = $items->get($orderIndex % $items->count());
            $selected = $item->variantOptions
                ->filter(fn ($option) => $option->pivot->is_active)
                ->groupBy('variant_id')
                ->flatMap(function ($options) {
                    $variant = $options->first()->variant;
                    return $options->take((int) $variant->min_select)->map(fn ($option) => [
                        'id' => (int) $option->id,
                        'name' => $option->name,
                        'variant_id' => (int) $option->variant_id,
                        'variant_name' => $variant->name,
                        'additional_price' => (float) $option->pivot->additional_price,
                    ]);
                })->values()->all();
            $variantPrice = collect($selected)->sum('additional_price');
            $quantity = ($orderIndex % 3) + 1;
            $unitPrice = round((float) $item->base_price + $variantPrice, 2);
            $lineTotal = round($unitPrice * $quantity, 2);
            OrderItem::create([
                'order_id' => $order->id,
                'menu_item_id' => $item->id,
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'discount' => 0,
                'total_price' => $lineTotal,
                'notes' => $orderIndex % 2 === 0 ? 'Sample preparation note.' : null,
                'status' => match ($order->status) { 'preparing' => 'preparing', 'ready', 'served', 'completed' => 'ready', default => 'pending' },
                'variant_options' => $selected,
            ]);

            $tax = round($lineTotal * 0.18, 2);
            $service = $order->order_type === 'dine_in' ? round($lineTotal * 0.05, 2) : 0;
            $grandTotal = $lineTotal + $tax + $service;
            $balanceDue = $order->status === 'cancelled' ? 0 : $grandTotal;
            $order->update([
                'subtotal' => $lineTotal,
                'discount_total' => 0,
                'tax_total' => $tax,
                'service_charge_total' => $service,
                'grand_total' => $grandTotal,
                'paid_total' => 0,
                'balance_due' => $balanceDue,
                'payment_status' => 'unpaid',
            ]);
        }
    }
}
