<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;
use App\Models\Order;

class StoreOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }


    public function rules(): array
    {
        return [

            'branch_id' => 'required|exists:branches,id',

            'order_number' => [
                'nullable',
                'string',
                'max:50',
                Rule::unique('orders', 'order_number'),
            ],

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

            'order_source' => 'nullable|in:admin_dashboard,waiter_ordering',

            'status' => 'nullable|in:draft,confirmed,preparing,ready,served,out_for_delivery,delivered,completed,cancelled',

            'payment_status' => 'nullable|in:unpaid,partial,paid,partially_refunded,refunded',
            'subtotal' => 'nullable|numeric|min:0',
            'discount_total' => 'nullable|numeric|min:0',
            'include_tax' => 'nullable|boolean',
            'tax_total' => 'nullable|numeric|min:0',
            'service_charge_total' => 'nullable|numeric|min:0',
            'grand_total' => 'nullable|numeric|min:0',
            'paid_total' => 'nullable|numeric|min:0',
            'balance_due' => 'nullable|numeric|min:0',
            'customer_note' => 'nullable|string',
            'internal_note' => 'nullable|string',

            'items' => 'sometimes|array',
            'items.*.menu_item_id' => 'required|exists:menu_items,id',
            'items.*.quantity' => 'required|integer|min:1',
            'items.*.unit_price' => 'required|numeric|min:0',
            'items.*.discount' => 'nullable|numeric|min:0',
            'items.*.total_price' => 'nullable|numeric|min:0',
            'items.*.notes' => 'nullable|string|max:500',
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
            if (empty($this->input('items'))) {
                $validator->errors()->add('items', 'At least one order item is required, including for draft orders.');
            }
            if ($this->input('order_type') === 'dine_in' && $this->input('status', 'confirmed') !== 'draft') {
                if (!$this->input('table_id')) {
                    $validator->errors()->add('table_id', 'Select a table before placing a dine-in order.');
                }
                if (!$this->integer('seat_count')) {
                    $validator->errors()->add('seat_count', 'Enter the number of guests before placing a dine-in order.');
                }
            }
            $status = $this->input('status', 'confirmed');
            if ($this->input('order_type') === 'delivery' && $status === 'served') {
                $validator->errors()->add('status', 'Delivery orders must use the delivery milestones.');
            }
            if ($this->input('order_type') !== 'delivery' && in_array($status, ['out_for_delivery', 'delivered'], true)) {
                $validator->errors()->add('status', 'Only delivery orders can use delivery milestones.');
            }
            $this->validateAvailableSeats($validator);
        });
    }

    private function occupiesTable(): bool
    {
        return $this->input('order_type') === 'dine_in'
            && $this->input('table_id')
            && in_array($this->input('status', 'confirmed'), Order::TABLE_OCCUPYING_STATUSES, true);
    }

    private function validateAvailableSeats(Validator $validator): void
    {
        if (!$this->occupiesTable() || !$this->integer('seat_count')) return;
        $tableIds = $this->input('table_ids', [$this->input('table_id')]);
        $tableIds = array_values(array_filter(array_map('intval', (array) $tableIds)));
        if (!$tableIds) return;
        $tables = \App\Models\RestaurantTable::whereIn('id', $tableIds)->get();
        $available = $tables->sum(function ($table) {
            $legacyOccupied = \App\Models\Order::where('table_id', $table->id)
                ->whereDoesntHave('tables')->where('order_type', 'dine_in')
                ->whereIn('status', Order::TABLE_OCCUPYING_STATUSES)->sum('seat_count');
            $assignedOccupied = \Illuminate\Support\Facades\DB::table('order_restaurant_table as ort')
                ->join('orders', 'orders.id', '=', 'ort.order_id')
                ->where('ort.restaurant_table_id', $table->id)->where('orders.order_type', 'dine_in')
                ->whereIn('orders.status', Order::TABLE_OCCUPYING_STATUSES)->sum('ort.seat_count');
            return max(0, (int) $table->capacity - (int) $legacyOccupied - (int) $assignedOccupied);
        });
        if ($this->integer('seat_count') > $available) {
            $validator->errors()->add('seat_count', 'The selected tables do not have enough combined available seats.');
        }
    }
}
