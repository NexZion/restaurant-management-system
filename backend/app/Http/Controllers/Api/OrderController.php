<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\MenuItem;
use App\Http\Requests\StoreOrderRequest;
use App\Http\Requests\UpdateOrderRequest;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function index(Request $request)
    {
        $orders = Order::with([
            'branch',
            'table',
            'tables',
            'customer',
            'creator',
            'assignedBy',
            'items.menuItem.images',
            'payments'
        ])->latest()->get();

        return response()->json([
            'success' => true,
            'data' => $orders
        ]);
    }

    public function kitchenQueue(Request $request)
    {
        $query = Order::with([
            'branch',
            'table',
            'tables',
            'customer',
            'items.menuItem',
        ])->whereIn('status', ['confirmed', 'preparing', 'ready']);

        if ($request->user()?->branch_id) {
            $query->where('branch_id', $request->user()->branch_id);
        } elseif ($request->filled('branch_id')) {
            $query->where('branch_id', $request->integer('branch_id'));
        }

        return response()->json([
            'success' => true,
            'data' => $query->orderBy('ordered_at')->limit(100)->get(),
        ]);
    }

    public function store(StoreOrderRequest $request)
    {
        $validated = $request->validated();
        $orderItems = collect($validated['items'] ?? []);
        $accessLevel = (int) ($request->user()?->role?->access_level ?? 0);

        $branchId = $request->user()?->branch_id ?? $validated['branch_id'] ?? null;
        $orderItems = collect($this->validateVariantSelections($orderItems->all(), $branchId));

        if ($accessLevel <= 70) {
            foreach ($orderItems as $itemPayload) {
                $menuItem = MenuItem::with(['variantOptions', 'branches'])->findOrFail($itemPayload['menu_item_id']);
                $variantPrice = collect($itemPayload['variant_options'] ?? [])->sum(function ($selected) use ($menuItem) {
                    $option = $menuItem->variantOptions->firstWhere('id', $selected['id']);
                    return (float) ($option?->pivot?->additional_price ?? 0);
                });
                $branchSellingPrice = $menuItem->branches
                    ->first(fn ($branch) => (int) $branch->id === (int) $branchId)
                    ?->pivot
                    ?->selling_price;
                $expectedPrice = (float) ($branchSellingPrice ?? $menuItem->base_price) + $variantPrice;

                if (round((float) $itemPayload['unit_price'], 2) !== round($expectedPrice, 2)) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Your role cannot change menu item unit prices.',
                    ], 403);
                }
            }
        }

        $order = DB::transaction(function () use ($validated, $orderItems, $request) {
            $orderPayload = $validated;
            unset($orderPayload['items']);
            $tableIds = $orderPayload['table_ids'] ?? (isset($orderPayload['table_id']) ? [$orderPayload['table_id']] : []);
            unset($orderPayload['table_ids']);

            $orderNumber = $orderPayload['order_number'] ?? $this->generateOrderNumber();
            $orderPayload['branch_id'] =
                $request->user()?->branch_id ?? $orderPayload['branch_id'] ?? null;
            $orderPayload['order_source'] = $orderPayload['order_source'] ?? 'admin_dashboard';
            $subTotal = $orderItems->sum(function ($itemPayload) {
                return (float) $itemPayload['unit_price'] * (int) $itemPayload['quantity'];
            });
            $itemDiscount = $orderItems->sum(function ($itemPayload) {
                return (float) ($itemPayload['discount'] ?? 0) * (int) $itemPayload['quantity'];
            });
            $discount = $itemDiscount + (float) ($orderPayload['discount_total'] ?? 0);
            $canEditCharges = (int) ($request->user()?->role?->access_level ?? 0) > 70;
            $includeTax = $canEditCharges && filter_var($orderPayload['include_tax'] ?? false, FILTER_VALIDATE_BOOLEAN);
            $taxableAmount = max(0, $subTotal - $discount);
            $taxTotal = $includeTax ? round($taxableAmount * 0.18, 2) : 0;
            $serviceChargeTotal = $canEditCharges
                ? (float) ($orderPayload['service_charge_total'] ?? 0)
                : 0;
            $grandTotal = max(0, $subTotal - $discount + $taxTotal + $serviceChargeTotal);
            $status = $orderPayload['status'] ?? 'draft';
            $now = now();
            $lifecycleStatuses = $orderPayload['order_type'] === 'delivery'
                ? ['confirmed', 'preparing', 'ready', 'out_for_delivery', 'delivered', 'completed']
                : ['confirmed', 'preparing', 'ready', 'served', 'completed'];
            $lifecycleIndex = array_search($status, $lifecycleStatuses, true);

            $order = Order::create(array_merge($orderPayload, [
                'order_number' => $orderNumber,
                'created_by' => $request->user()?->id,
                'assigned_by' => $request->user()?->id,
                'status' => $status,
                'payment_status' => $orderPayload['payment_status'] ?? 'unpaid',
                'subtotal' => $subTotal,
                'discount_total' => $discount,
                'tax_total' => $taxTotal,
                'service_charge_total' => $serviceChargeTotal,
                'grand_total' => $grandTotal,
                'paid_total' => $orderPayload['paid_total'] ?? 0,
                'balance_due' => $orderPayload['balance_due'] ?? $grandTotal,
                'ordered_at' => $orderPayload['ordered_at'] ?? now(),
                'confirmed_at' => $lifecycleIndex !== false && $lifecycleIndex >= 0 ? $now : null,
                'preparing_at' => $lifecycleIndex !== false && $lifecycleIndex >= 1 ? $now : null,
                'ready_at' => $lifecycleIndex !== false && $lifecycleIndex >= 2 ? $now : null,
                'served_at' => $status === 'served' ? $now : null,
                'out_for_delivery_at' => $status === 'out_for_delivery' ? $now : null,
                'delivered_at' => $status === 'delivered' ? $now : null,
                'completed_at' => $status === 'completed' ? $now : null,
                'cancelled_at' => $status === 'cancelled' ? $now : null,
            ]));

            foreach ($orderItems as $itemPayload) {
                $order->items()->create($itemPayload);
            }
            $this->syncOrderTables($order, $tableIds, (int) ($orderPayload['seat_count'] ?? 0));

            return $order;
        });

        return response()->json([
            'success' => true,
            'message' => 'Order created successfully',
            'data' => $order->load('items')
        ], 201);
    }

    private function validateVariantSelections(array $items, ?int $branchId): array
    {
        $normalizedItems = [];
        foreach ($items as $itemIndex => $itemPayload) {
            $menuItem = MenuItem::with(['variantOptions.variant', 'branchVariantAvailabilities'])
                ->findOrFail($itemPayload['menu_item_id']);
            $branchAvailability = $menuItem->branchVariantAvailabilities
                ->where('branch_id', $branchId)
                ->keyBy('variant_option_id');
            $availableOptions = $menuItem->variantOptions->filter(function ($option) use ($branchId, $branchAvailability) {
                $branchOption = $branchId ? $branchAvailability->get($option->id) : null;
                return (bool) $option->pivot->is_active
                    && (bool) $option->is_active
                    && (bool) $option->variant?->is_active
                    && (bool) ($branchOption?->is_available ?? true);
            });
            $selectedIds = collect($itemPayload['variant_options'] ?? [])->pluck('id')->map(fn ($id) => (int) $id);

            if ($selectedIds->unique()->count() !== $selectedIds->count()
                || $selectedIds->diff($availableOptions->pluck('id')->map(fn ($id) => (int) $id))->isNotEmpty()) {
                throw ValidationException::withMessages([
                    "items.{$itemIndex}.variant_options" => 'One or more selected options are unavailable for this menu item.',
                ]);
            }

            foreach ($availableOptions->groupBy('variant_id') as $variantOptions) {
                $variant = $variantOptions->first()->variant;
                $count = $selectedIds->intersect($variantOptions->pluck('id')->map(fn ($id) => (int) $id))->count();
                if ($count < (int) $variant->min_select || $count > (int) $variant->max_select) {
                    throw ValidationException::withMessages([
                        "items.{$itemIndex}.variant_options" => "Select between {$variant->min_select} and {$variant->max_select} options for {$variant->name}.",
                    ]);
                }
            }

            $optionsById = $availableOptions->keyBy('id');
            $itemPayload['variant_options'] = $selectedIds->map(function ($id) use ($optionsById) {
                $option = $optionsById->get($id);
                return [
                    'id' => (int) $option->id,
                    'name' => $option->name,
                    'variant_id' => (int) $option->variant_id,
                    'variant_name' => $option->variant?->name,
                    'additional_price' => (float) $option->pivot->additional_price,
                ];
            })->values()->all();
            $normalizedItems[] = $itemPayload;
        }

        return $normalizedItems;
    }

    private function generateOrderNumber(): string
    {
        do {
            $orderNumber = sprintf('ORD - %06d', random_int(0, 999999));
        } while (Order::where('order_number', $orderNumber)->exists());

        return $orderNumber;
    }

    public function show($id)
    {
        $order = Order::with([
            'branch',
            'table',
            'tables',
            'customer',
            'creator',
            'assignedBy',
            'items.menuItem.images',
            'payments'
        ])->find($id);

        if (!$order) {

            return response()->json([
                'success' => false,
                'message' => 'Order not found'
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data' => $order
        ]);
    }
    public function update(UpdateOrderRequest $request, Order $order)
    {
        $validated = $request->validated();
        $tableIds = array_key_exists('table_ids', $validated)
            ? ($validated['table_ids'] ?? [])
            : ($order->tables()->pluck('restaurant_tables.id')->all() ?: (isset($validated['table_id']) ? [$validated['table_id']] : []));
        unset($validated['table_ids']);
        $items = $validated['items'] ?? null;
        $itemsMode = $items === null
            ? null
            : ($validated['items_mode'] ?? (in_array($order->status, ['draft', 'confirmed'], true) ? 'replace' : 'append'));
        unset($validated['items_mode']);
        if ($items !== null) {
            $branchId = $request->user()?->branch_id ?? $validated['branch_id'] ?? null;
            $items = $this->validateVariantSelections($items, $branchId);
        }
        unset($validated['items']);
        $status = $validated['status'];
        $now = now();
        $canEditCharges = (int) ($request->user()?->role?->access_level ?? 0) >= 60;

        $validated['assigned_by'] = $request->user()?->id;
        if ($items !== null) {
            $addedSubtotal = collect($items)->sum(
                fn ($item) => (float) $item['unit_price'] * (int) $item['quantity']
            );
            $addedItemDiscount = collect($items)->sum(
                fn ($item) => (float) ($item['discount'] ?? 0) * (int) $item['quantity']
            );
            if ($itemsMode === 'append') {
                $existingItems = $order->items()->get();
                $existingItemDiscount = $existingItems->sum(
                    fn ($item) => (float) $item->discount * (int) $item->quantity
                );
                $overallDiscount = max(0, (float) $order->discount_total - $existingItemDiscount);
                $validated['subtotal'] = round((float) $order->subtotal + $addedSubtotal, 2);
                $validated['sub_total'] = $validated['subtotal'];
                $validated['discount_total'] = round(
                    $overallDiscount + $existingItemDiscount + $addedItemDiscount,
                    2,
                );
            } else {
                $validated['sub_total'] = $addedSubtotal;
                $validated['subtotal'] = $addedSubtotal;
                $validated['discount_total'] =
                    $addedItemDiscount + (float) ($validated['discount_total'] ?? 0);
            }
        }
        $recalculateExistingTax = $itemsMode === 'append' && (float) $order->tax_total > 0;
        if ($canEditCharges || $recalculateExistingTax) {
            $includeTax = $canEditCharges
                ? filter_var($validated['include_tax'] ?? false, FILTER_VALIDATE_BOOLEAN)
                : true;
            $taxableAmount = max(
                0,
                (float) ($validated['subtotal'] ?? $order->subtotal) -
                (float) ($validated['discount_total'] ?? $order->discount_total)
            );
            $validated['tax_total'] = $includeTax ? round($taxableAmount * 0.18, 2) : 0;
            $validated['service_charge_total'] = $canEditCharges
                ? (float) ($validated['service_charge_total'] ?? 0)
                : (float) $order->service_charge_total;
            $validated['grand_total'] = $taxableAmount
                + $validated['tax_total']
                + $validated['service_charge_total'];
        } else {
            unset($validated['include_tax'], $validated['tax_total'], $validated['service_charge_total']);
        }

        if ($items !== null) {
            // Keep earlier payments intact and turn any new amount into a balance due.
            $paidTotal = round((float) $order->paid_total, 2);
            $grandTotal = round((float) ($validated['grand_total'] ?? $order->grand_total), 2);
            $balanceDue = max(0, round($grandTotal - $paidTotal, 2));
            $validated['paid_total'] = $paidTotal;
            $validated['balance_due'] = $balanceDue;
            $validated['payment_status'] = $balanceDue <= 0.001
                ? 'paid'
                : ($paidTotal > 0 ? 'partial' : 'unpaid');
        }

        if ($itemsMode === 'append'
            && in_array($order->status, ['preparing', 'ready', 'served', 'out_for_delivery', 'delivered'], true)) {
            $status = 'preparing';
            $validated['status'] = $status;
        }

        if ($status !== $order->status) {
            $timestampField = [
                'confirmed' => 'confirmed_at',
                'preparing' => 'preparing_at',
                'ready' => 'ready_at',
                'served' => 'served_at',
                'out_for_delivery' => 'out_for_delivery_at',
                'delivered' => 'delivered_at',
                'completed' => 'completed_at',
                'cancelled' => 'cancelled_at',
            ][$status] ?? null;
            if ($timestampField) {
                $validated[$timestampField] = $now;
            }
        }

        DB::transaction(function () use ($order, $validated, $items, $itemsMode, $tableIds) {
            if ($items !== null) {
                if ($itemsMode !== 'append') {
                    $order->items()->delete();
                }
                $kotBatch = $itemsMode === 'append'
                    ? ((int) OrderItem::withTrashed()->where('order_id', $order->id)->max('kot_batch')) + 1
                    : 1;
                foreach ($items as $item) {
                    $quantity = (int) $item['quantity'];
                    $unitPrice = (float) $item['unit_price'];
                    $discount = (float) ($item['discount'] ?? 0);

                    $order->items()->create([
                        'kot_batch' => $kotBatch,
                        'menu_item_id' => $item['menu_item_id'],
                        'quantity' => $quantity,
                        'unit_price' => $unitPrice,
                        'discount' => $discount,
                        'total_price' => $unitPrice * $quantity,
                        'notes' => $item['notes'] ?? null,
                        'variant_options' => $item['variant_options'] ?? [],
                    ]);
                }
            }

            $order->update($validated);
            $this->syncOrderTables($order, $tableIds, (int) ($validated['seat_count'] ?? $order->seat_count));
        });

        return response()->json([
            'success' => true,
            'message' => 'Order updated successfully',
            'data' => $order
        ]);
    }

    private function syncOrderTables(Order $order, array $tableIds, int $seatCount): void
    {
        $tableIds = array_values(array_unique(array_filter(array_map('intval', $tableIds))));
        if ($order->order_type !== 'dine_in' || !$tableIds) {
            $order->tables()->sync([]);
            return;
        }
        $remaining = in_array($order->status, Order::TABLE_OCCUPYING_STATUSES, true) ? $seatCount : 0;
        $assignments = [];
        $tablesById = \App\Models\RestaurantTable::whereIn('id', $tableIds)->get()->keyBy('id');
        foreach ($tableIds as $tableId) {
            $table = $tablesById->get($tableId);
            if (!$table) continue;
            $legacyOccupied = Order::where('table_id', $table->id)->whereDoesntHave('tables')
                ->where('order_type', 'dine_in')->whereIn('status', Order::TABLE_OCCUPYING_STATUSES)
                ->where('id', '<>', $order->id)->sum('seat_count');
            $assignedOccupied = DB::table('order_restaurant_table as ort')->join('orders', 'orders.id', '=', 'ort.order_id')
                ->where('ort.restaurant_table_id', $table->id)->where('orders.order_type', 'dine_in')
                ->whereIn('orders.status', Order::TABLE_OCCUPYING_STATUSES)->where('orders.id', '<>', $order->id)->sum('ort.seat_count');
            $free = max(0, (int) $table->capacity - (int) $legacyOccupied - (int) $assignedOccupied);
            $assigned = min($free, $remaining);
            $assignments[$table->id] = ['seat_count' => $assigned];
            $remaining -= $assigned;
        }
        $order->tables()->sync($assignments);
    }
    public function destroy(Order $order)
    {
        $order->delete();

        return response()->json([
            'success' => true,
            'message' => 'Order deleted successfully'
        ]);
    }
}
