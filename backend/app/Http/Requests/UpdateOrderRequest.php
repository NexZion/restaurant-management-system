<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Contracts\Validation\Validator;
use App\Models\Order;
use App\Models\RestaurantTable;

class UpdateOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [

            'branch_id' => 'required|exists:branches,id',

            'table_id' => 'nullable|exists:restaurant_tables,id',
            'table_ids' => 'nullable|array|min:1',
            'table_ids.*' => 'integer|distinct|exists:restaurant_tables,id',

            'seat_count' => 'nullable|integer|min:1',

            'customer_id' => 'nullable|exists:customers,id',
            'delivery_details' => 'nullable|array',
            'delivery_details.name' => 'nullable|string|max:255',
            'delivery_details.address_line1' => 'nullable|string|max:255',
            'delivery_details.address_line2' => 'nullable|string|max:255',
            'delivery_details.city' => 'nullable|string|max:100',
            'delivery_details.district' => 'nullable|string|max:100',
            'delivery_details.postal_code' => 'nullable|string|max:20',
            'delivery_details.phone' => 'nullable|string|max:30',
            'billing_details' => 'nullable|array',
            'billing_details.name' => 'nullable|string|max:255',
            'billing_details.address_line1' => 'nullable|string|max:255',
            'billing_details.address_line2' => 'nullable|string|max:255',
            'billing_details.city' => 'nullable|string|max:100',
            'billing_details.district' => 'nullable|string|max:100',
            'billing_details.postal_code' => 'nullable|string|max:20',
            'billing_details.phone' => 'nullable|string|max:30',

            'order_type' => 'required|in:dine_in,takeaway,delivery,bulk',

            'status' => 'required|in:draft,confirmed,preparing,ready,served,out_for_delivery,delivered,completed,cancelled',
            'payment_status' => 'required|in:unpaid,partial,paid,partially_refunded,refunded',
            'customer_note' => 'nullable|string',
            'internal_note' => 'nullable|string',
            'cancellation_reason' => 'nullable|string|max:1000',
            'discount_total' => 'nullable|numeric|min:0',
            'grand_total' => 'nullable|numeric|min:0',
            'include_tax' => 'nullable|boolean',
            'tax_total' => 'nullable|numeric|min:0',
            'service_charge_total' => 'nullable|numeric|min:0',
            'paid_total' => 'nullable|numeric|min:0',
            'balance_due' => 'nullable|numeric|min:0',
            'items' => 'sometimes|array',
            'items_mode' => 'nullable|in:append,replace',
            'items.*.menu_item_id' => 'required_with:items|exists:menu_items,id',
            'items.*.quantity' => 'required_with:items|integer|min:1',
            'items.*.unit_price' => 'required_with:items|numeric|min:0',
            'items.*.discount' => 'nullable|numeric|min:0',
            'items.*.variant_options' => 'nullable|array',
            'items.*.variant_options.*.id' => 'required|integer|exists:variant_options,id',
            'items.*.variant_options.*.name' => 'required|string|max:100',
            'items.*.variant_options.*.variant_id' => 'required|integer|exists:variants,id',
            'items.*.variant_options.*.variant_name' => 'nullable|string|max:100',
            'items.*.variant_options.*.additional_price' => 'required|numeric|min:0',
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator) {
            $order = $this->route('order');
            if ($order instanceof Order
                && $order->status === 'completed'
                && $this->exists('items')) {
                $validator->errors()->add('items', 'Completed orders cannot have more items added.');
            }
            if ($order instanceof Order
                && $this->exists('items')
                && !in_array($order->status, ['draft', 'confirmed'], true)
                && $this->input('items_mode') !== 'append') {
                $validator->errors()->add('items', 'Items on an order that has started preparation can only be added, not removed or changed.');
            }

            if ($this->input('status') === 'draft') {
                $items = $this->input('items');
                if ((is_array($items) && count($items) === 0)
                    || (!is_array($items) && $order instanceof Order && !$order->items()->exists())) {
                    $validator->errors()->add('items', 'At least one order item is required, including for draft orders.');
                }
                return;
            }

            if ($this->input('order_type') === 'dine_in') {
                if (!$this->input('table_id')) {
                    $validator->errors()->add('table_id', 'Select a table before placing a dine-in order.');
                }
                if (!$this->integer('seat_count')) {
                    $validator->errors()->add('seat_count', 'Enter the number of guests before placing a dine-in order.');
                }
            }
            if ($this->input('order_type') === 'delivery' && $this->input('status') === 'served') {
                $validator->errors()->add('status', 'Delivery orders must use the delivery milestones.');
            }
            if ($this->input('order_type') !== 'delivery' && in_array($this->input('status'), ['out_for_delivery', 'delivered'], true)) {
                $validator->errors()->add('status', 'Only delivery orders can use delivery milestones.');
            }

            $this->validateAvailableSeats($validator);

            $items = $this->input('items');
            if (is_array($items)) {
                if (count($items) === 0) {
                    $validator->errors()->add('items', 'At least one order item is required to place the order.');
                }
                return;
            }

            if ($order instanceof Order && !$order->items()->exists()) {
                $validator->errors()->add('items', 'At least one order item is required to place the order.');
            }
        });
    }

    private function validateAvailableSeats(Validator $validator): void
    {
        $order = $this->route('order');
        if (!$order instanceof Order) return;

        $tableId = $this->input('table_id', $order->table_id);
        $seatCount = $this->has('seat_count') ? $this->integer('seat_count') : (int) $order->seat_count;
        $orderType = $this->input('order_type', $order->order_type);
        $currentTableIds = $order instanceof Order ? $order->tables()->pluck('restaurant_tables.id')->map(fn ($id) => (int) $id)->sort()->values()->all() : [];
        $requestedTableIds = collect($this->input('table_ids', $currentTableIds ?: [$tableId]))->map(fn ($id) => (int) $id)->sort()->values()->all();
        $isPlacingDraft = $order->status === 'draft'
            && in_array($this->input('status'), Order::TABLE_OCCUPYING_STATUSES, true);
        $seatingChanged = (string) ($tableId ?? '') !== (string) ($order->table_id ?? '')
            || $seatCount !== (int) $order->seat_count
            || $orderType !== $order->order_type
            || $requestedTableIds !== $currentTableIds;

        if ((!$isPlacingDraft && !$seatingChanged)
            || !$tableId || !$seatCount || $orderType !== 'dine_in'
            || !in_array($this->input('status'), Order::TABLE_OCCUPYING_STATUSES, true)) {
            return;
        }
        $tableIds = array_values(array_filter(array_map('intval', (array) $this->input('table_ids', $currentTableIds ?: [$tableId]))));
        $tables = RestaurantTable::whereIn('id', $tableIds)->get();
        $available = $tables->sum(function ($table) use ($order) {
            $legacyOccupied = Order::where('table_id', $table->id)->whereDoesntHave('tables')
                ->where('order_type', 'dine_in')->whereIn('status', Order::TABLE_OCCUPYING_STATUSES)
                ->when($order instanceof Order, fn ($query) => $query->where('id', '<>', $order->id))->sum('seat_count');
            $assignedOccupied = \Illuminate\Support\Facades\DB::table('order_restaurant_table as ort')
                ->join('orders', 'orders.id', '=', 'ort.order_id')->where('ort.restaurant_table_id', $table->id)
                ->where('orders.order_type', 'dine_in')->whereIn('orders.status', Order::TABLE_OCCUPYING_STATUSES)
                ->when($order instanceof Order, fn ($query) => $query->where('orders.id', '<>', $order->id))->sum('ort.seat_count');
            return max(0, (int) $table->capacity - (int) $legacyOccupied - (int) $assignedOccupied);
        });
        if ($seatCount > $available) {
            $validator->errors()->add('seat_count', 'The selected tables do not have enough combined available seats.');
        }
    }
}
