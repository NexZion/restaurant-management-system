<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\MenuItem;
use App\Models\Customer;
use App\Http\Requests\StoreOrderRequest;
use App\Http\Requests\UpdateOrderRequest;
use Illuminate\Validation\ValidationException;
use App\Support\BranchContext;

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
        ])->when($request->attributes->get('branch_context') !== 'all' && $request->attributes->has('branch_context'), function ($query) use ($request): void {
            $query->where('branch_id', (int) $request->attributes->get('branch_context'));
        })->when(!$request->attributes->has('branch_context') && $request->user()?->branch_id, function ($query) use ($request): void {
            $query->where('branch_id', $request->user()->branch_id);
        })->latest()->get();

        $orders = $this->redactDeliveryDetails($orders, $request);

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

        if ($request->attributes->has('branch_context') && $request->attributes->get('branch_context') !== 'all') {
            $query->where('branch_id', (int) $request->attributes->get('branch_context'));
        } elseif ($request->user()?->branch_id) {
            $query->where('branch_id', $request->user()->branch_id);
        } elseif ($request->filled('branch_id')) {
            $query->where('branch_id', $request->integer('branch_id'));
        }

        $orders = $this->redactDeliveryDetails($query->orderBy('ordered_at')->limit(100)->get(), $request);

        return response()->json([
            'success' => true,
            'data' => $orders,
        ]);
    }

    public function store(StoreOrderRequest $request)
    {
        $validated = $request->validated();
        $orderItems = collect($validated['items'] ?? []);
        $canOverridePrices = in_array('orders.price_override', $request->user()->effectivePermissions(), true);

        $branchId = BranchContext::id($request) ?? $validated['branch_id'] ?? null;
        $this->ensureCustomerBranch($branchId ? (int) $branchId : null, isset($validated['customer_id']) ? (int) $validated['customer_id'] : null);
        $orderItems = collect($this->validateVariantSelections($orderItems->all(), $branchId));

        if (!$canOverridePrices) {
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
            $deliveryDetails = $orderPayload['delivery_details'] ?? [];
            $billingDetails = $orderPayload['billing_details'] ?? [];
            unset($orderPayload['delivery_details'], $orderPayload['billing_details']);
            if (($orderPayload['order_type'] ?? null) === 'delivery') {
                if (empty($orderPayload['customer_id']) && ($orderPayload['status'] ?? 'confirmed') !== 'draft' && !empty($deliveryDetails['phone'])) {
                    $customer = Customer::firstOrCreate(
                        ['phone' => $deliveryDetails['phone']],
                        [
                            'customer_code' => Customer::generateCustomerCode(),
                            'first_name' => $deliveryDetails['name'] ?? 'Delivery customer',
                            'address_line1' => $deliveryDetails['address_line1'] ?? null,
                            'address_line2' => $deliveryDetails['address_line2'] ?? null,
                            'city' => $deliveryDetails['city'] ?? null,
                            'district' => $deliveryDetails['district'] ?? null,
                            'postal_code' => $deliveryDetails['postal_code'] ?? null,
                            'customer_type' => 'regular',
                            'status' => 'active',
                        ]
                    );
                    $orderPayload['customer_id'] = $customer->id;
                }
                foreach (['delivery' => $deliveryDetails, 'billing' => $billingDetails] as $prefix => $details) {
                    foreach (['name', 'address_line1', 'address_line2', 'city', 'district', 'postal_code', 'phone'] as $field) {
                        $orderPayload["{$prefix}_{$field}"] = $details[$field] ?? null;
                    }
                }
            }
            $tableIds = $orderPayload['table_ids'] ?? (isset($orderPayload['table_id']) ? [$orderPayload['table_id']] : []);
            unset($orderPayload['table_ids']);

            $orderNumber = $orderPayload['order_number'] ?? $this->generateOrderNumber();
            $orderPayload['branch_id'] = BranchContext::id($request) ?? $orderPayload['branch_id'] ?? null;
            if (!empty($orderPayload['customer_id']) && !empty($orderPayload['branch_id'])) {
                Customer::whereKey($orderPayload['customer_id'])->first()?->branches()->syncWithoutDetaching([(int) $orderPayload['branch_id']]);
            }
            $orderPayload['order_source'] = $orderPayload['order_source'] ?? 'admin_dashboard';
            $subTotal = $orderItems->sum(function ($itemPayload) {
                return (float) $itemPayload['unit_price'] * (int) $itemPayload['quantity'];
            });
            $itemDiscount = $orderItems->sum(function ($itemPayload) {
                return (float) ($itemPayload['discount'] ?? 0) * (int) $itemPayload['quantity'];
            });
            $discount = $itemDiscount + (float) ($orderPayload['discount_total'] ?? 0);
            $canEditCharges = in_array('orders.price_override', $request->user()->effectivePermissions(), true);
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
            'data' => $this->redactDeliveryDetails(collect([$order->load('items')]), $request)->first()
        ], 201);
    }

    private function ensureCustomerBranch(?int $branchId, ?int $customerId): void
    {
        if (!$branchId || !$customerId) {
            return;
        }

        $belongsToBranch = Customer::query()
            ->whereKey($customerId)
            ->where(fn ($query) => $query
                ->whereHas('branches', fn ($branches) => $branches->where('branches.id', $branchId))
                ->orWhereHas('orders', fn ($orders) => $orders->where('branch_id', $branchId)))
            ->exists();

        if (!$belongsToBranch) {
            throw ValidationException::withMessages(['customer_id' => 'Choose a customer available to the selected branch.']);
        }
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

    public function show(Request $request, $id)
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

        $order = $this->redactDeliveryDetails(collect([$order]), $request)->first();

        return response()->json([
            'success' => true,
            'data' => $order
        ]);
    }

    private function redactDeliveryDetails(\Illuminate\Support\Collection $orders, Request $request): \Illuminate\Support\Collection
    {
        if (in_array('orders.view_delivery_details', $request->user()->effectivePermissions(), true)) {
            return $orders;
        }

        $fields = [
            'delivery_name', 'delivery_address_line1', 'delivery_address_line2', 'delivery_city',
            'delivery_district', 'delivery_postal_code', 'delivery_phone', 'billing_name',
            'billing_address_line1', 'billing_address_line2', 'billing_city', 'billing_district',
            'billing_postal_code', 'billing_phone',
        ];

        return $orders->each(function (Order $order) use ($fields): void {
            foreach ($fields as $field) {
                $order->setAttribute($field, null);
            }
            if ($order->relationLoaded('customer')) {
                $order->unsetRelation('customer');
            }
        });
    }
    public function update(UpdateOrderRequest $request, Order $order)
    {
        $validated = $request->validated();
        $effectivePermissions = $request->user()->effectivePermissions();
        $statusPermission = match ($validated['status'] ?? null) {
            'cancelled' => 'orders.cancel',
            'out_for_delivery', 'delivered' => 'orders.delivery.update',
            'preparing', 'ready', 'served' => 'orders.kitchen.update',
            default => null,
        };
        if (!in_array('orders.update', $effectivePermissions, true) && $statusPermission
            && in_array($statusPermission, $effectivePermissions, true)) {
            $validated = array_intersect_key($validated, ['status' => true]);
        }
        $deliveryDetails = $validated['delivery_details'] ?? [];
        $billingDetails = $validated['billing_details'] ?? [];
        unset($validated['delivery_details'], $validated['billing_details']);
        if (($validated['order_type'] ?? $order->order_type) === 'delivery') {
            foreach (['delivery' => $deliveryDetails, 'billing' => $billingDetails] as $prefix => $details) {
                foreach (['name', 'address_line1', 'address_line2', 'city', 'district', 'postal_code', 'phone'] as $field) {
                    if (array_key_exists($field, $details)) $validated["{$prefix}_{$field}"] = $details[$field];
                }
            }
        }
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
            $branchId = BranchContext::id($request) ?? $validated['branch_id'] ?? null;
            $this->ensureCustomerBranch($branchId ? (int) $branchId : null, isset($validated['customer_id']) ? (int) $validated['customer_id'] : null);
            $items = $this->validateVariantSelections($items, $branchId);
            if (!in_array('orders.price_override', $effectivePermissions, true)) {
                foreach ($items as $itemPayload) {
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
                        return response()->json(['success' => false, 'message' => 'Your role cannot change menu item unit prices.'], 403);
                    }
                }
            }
        }
        unset($validated['items']);
        $status = $validated['status'];
        $now = now();
        $canEditCharges = in_array('orders.price_override', $effectivePermissions, true);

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
            if (($validated['order_type'] ?? $order->order_type) === 'delivery'
                && empty($validated['customer_id'])
                && ($validated['status'] ?? $order->status) !== 'draft'
                && !empty($validated['delivery_phone'])) {
                $customer = Customer::firstOrCreate(
                    ['phone' => $validated['delivery_phone']],
                    [
                        'customer_code' => Customer::generateCustomerCode(),
                        'first_name' => $validated['delivery_name'] ?? 'Delivery customer',
                        'address_line1' => $validated['delivery_address_line1'] ?? null,
                        'address_line2' => $validated['delivery_address_line2'] ?? null,
                        'city' => $validated['delivery_city'] ?? null,
                        'district' => $validated['delivery_district'] ?? null,
                        'postal_code' => $validated['delivery_postal_code'] ?? null,
                        'customer_type' => 'regular',
                        'status' => 'active',
                    ]
                );
                $validated['customer_id'] = $customer->id;
            }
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
            'data' => $this->redactDeliveryDetails(collect([$order]), $request)->first()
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
