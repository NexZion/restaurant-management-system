<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\Order;
use App\Models\OrderPayment;
use App\Models\Recipe;
use App\Models\Supplier;
use App\Support\BranchContext;
use Carbon\Carbon;
use Illuminate\Http\Request;

class ReportController extends Controller
{
    public function index(Request $request)
    {
        $filters = $request->validate([
            'from' => 'nullable|date',
            'to' => 'nullable|date|after_or_equal:from',
            'branch_id' => 'nullable|integer|exists:branches,id',
        ]);

        $from = Carbon::parse($filters['from'] ?? now()->subDays(29)->toDateString())->startOfDay();
        $to = Carbon::parse($filters['to'] ?? now()->toDateString())->endOfDay();
        $context = $request->attributes->get('branch_context');
        $activeBranchId = BranchContext::id($request);
        $branchId = $activeBranchId ?? ($context === 'all' ? ($filters['branch_id'] ?? null) : null);

        $ordersQuery = Order::with([
            'branch:id,name',
            'customer:id,first_name,last_name,customer_code',
            'creator:id,name',
            'table:id,table_number,capacity',
            'items.menuItem:id,name,sku',
        ])->whereBetween('ordered_at', [$from, $to]);
        if ($branchId) $ordersQuery->where('branch_id', $branchId);
        $orders = $ordersQuery->orderByDesc('ordered_at')->get();

        $salesOrders = $orders->whereNotIn('status', ['draft', 'cancelled'])->values();
        $grossSales = $salesOrders->sum(fn ($order) => (float) $order->grand_total);
        $paidTotal = $salesOrders->sum(fn ($order) => (float) $order->paid_total);
        $balanceDue = $salesOrders->sum(fn ($order) => (float) $order->balance_due);
        $branchStats = $salesOrders->groupBy('branch_id')->map(fn ($group) => [
            'branch_id' => $group->first()->branch_id,
            'branch' => $group->first()->branch?->name ?? 'Branch',
            'orders' => $group->count(),
            'sales' => round($group->sum(fn ($order) => (float) $order->grand_total), 2),
            'collected' => round($group->sum(fn ($order) => (float) $order->paid_total), 2),
        ])->values();
        $staffStats = $orders->groupBy('created_by')->map(fn ($group) => [
            'user_id' => $group->first()->created_by,
            'staff' => $group->first()->creator?->name ?? 'Deleted user',
            'orders' => $group->count(),
            'sales' => round($group->whereNotIn('status', ['draft', 'cancelled'])->sum(fn ($order) => (float) $order->grand_total), 2),
            'cancelled' => $group->where('status', 'cancelled')->count(),
        ])->sortByDesc('sales')->values();
        $tableStats = $salesOrders->where('order_type', 'dine_in')->filter(fn ($order) => $order->table_id)
            ->groupBy('table_id')->map(fn ($group) => [
                'table' => $group->first()->table?->table_number ?? 'Table',
                'orders' => $group->count(),
                'sales' => round($group->sum(fn ($order) => (float) $order->grand_total), 2),
            ])->sortByDesc('orders')->values();

        $dailySales = $salesOrders->groupBy(fn ($order) => Carbon::parse($order->ordered_at)->toDateString())
            ->map(fn ($group, $date) => [
                'date' => $date,
                'orders' => $group->count(),
                'sales' => round($group->sum(fn ($order) => (float) $order->grand_total), 2),
                'collected' => round($group->sum(fn ($order) => (float) $order->paid_total), 2),
            ])->sortKeys()->values();

        $itemStats = [];
        foreach ($salesOrders as $order) {
            foreach ($order->items as $item) {
                $id = $item->menu_item_id;
                $itemStats[$id] ??= [
                    'menu_item_id' => $id,
                    'name' => $item->menuItem?->name ?? 'Deleted menu item',
                    'sku' => $item->menuItem?->sku ?? '—',
                    'quantity' => 0,
                    'sales' => 0,
                    'orders' => 0,
                ];
                $itemStats[$id]['quantity'] += (int) $item->quantity;
                $itemStats[$id]['sales'] += max(0, ((float) $item->unit_price - (float) ($item->discount ?? 0)) * (int) $item->quantity);
                $itemStats[$id]['orders']++;
            }
        }
        $topItems = collect(array_values($itemStats))->sortByDesc('sales')->take(100)->values()
            ->map(fn ($item) => [...$item, 'sales' => round($item['sales'], 2)]);

        $customerStats = [];
        foreach ($salesOrders as $order) {
            if (!$order->customer) continue;
            $id = $order->customer_id;
            $customerStats[$id] ??= [
                'customer_id' => $id,
                'customer_code' => $order->customer->customer_code,
                'name' => trim($order->customer->first_name . ' ' . $order->customer->last_name),
                'orders' => 0,
                'sales' => 0,
            ];
            $customerStats[$id]['orders']++;
            $customerStats[$id]['sales'] += (float) $order->grand_total;
        }
        $customers = collect(array_values($customerStats))->sortByDesc('sales')->take(100)->values()
            ->map(fn ($customer) => [...$customer, 'sales' => round($customer['sales'], 2)]);

        $paymentQuery = OrderPayment::with(['order:id,order_number,branch_id,customer_id', 'order.customer:id,first_name,last_name'])
            ->whereBetween('created_at', [$from, $to])
            ->whereHas('order', function ($query) use ($branchId) {
                if ($branchId) $query->where('branch_id', $branchId);
                $query->whereNotIn('status', ['draft', 'cancelled']);
            });
        $payments = $paymentQuery->orderByDesc('created_at')->get();
        $paymentMethods = $payments->groupBy('payment_method')->map(fn ($group, $method) => [
            'method' => $method,
            'count' => $group->count(),
            'amount' => round($group->sum(fn ($payment) => (float) $payment->amount), 2),
        ])->values();
        $paymentRows = $payments->take(500)->map(fn ($payment) => [
            'id' => $payment->id,
            'date' => $payment->created_at?->toISOString(),
            'order_number' => $payment->order?->order_number ?? '—',
            'customer' => trim(($payment->order?->customer?->first_name ?? '') . ' ' . ($payment->order?->customer?->last_name ?? '')) ?: 'Walk-in customer',
            'method' => $payment->payment_method,
            'amount' => (float) $payment->amount,
            'reference' => $payment->transaction_reference,
        ])->values();

        $statusStats = $orders->groupBy('status')->map(fn ($group, $status) => [
            'status' => $status,
            'count' => $group->count(),
            'sales' => round($group->whereNotIn('status', ['draft', 'cancelled'])->sum(fn ($order) => (float) $order->grand_total), 2),
        ])->values();
        $typeStats = $salesOrders->groupBy('order_type')->map(fn ($group, $type) => [
            'type' => $type,
            'orders' => $group->count(),
            'sales' => round($group->sum(fn ($order) => (float) $order->grand_total), 2),
        ])->values();
        $orderRows = $orders->take(500)->map(fn ($order) => [
            'id' => $order->id,
            'date' => $order->ordered_at?->toISOString(),
            'order_number' => $order->order_number,
            'customer' => trim(($order->customer?->first_name ?? '') . ' ' . ($order->customer?->last_name ?? '')) ?: 'Walk-in customer',
            'branch' => $order->branch?->name ?? '—',
            'type' => $order->order_type,
            'status' => $order->status,
            'payment_status' => $order->payment_status,
            'total' => (float) $order->grand_total,
            'paid' => (float) $order->paid_total,
            'balance' => (float) $order->balance_due,
        ])->values();

        $durations = ['confirmation_to_ready' => [], 'ready_to_served' => [], 'out_for_delivery_to_delivered' => []];
        foreach ($orders as $order) {
            foreach ([
                ['confirmed_at', 'ready_at', 'confirmation_to_ready'],
                ['ready_at', 'served_at', 'ready_to_served'],
                ['out_for_delivery_at', 'delivered_at', 'out_for_delivery_to_delivered'],
            ] as [$start, $end, $key]) {
                if ($order->{$start} && $order->{$end}) {
                    $durations[$key][] = Carbon::parse($order->{$start})->diffInMinutes(Carbon::parse($order->{$end}));
                }
            }
        }
        $averageMinutes = collect($durations)->map(fn ($values) => count($values) ? round(array_sum($values) / count($values), 1) : null);

        $soldQuantities = [];
        foreach ($salesOrders as $order) {
            foreach ($order->items as $item) {
                $soldQuantities[$item->menu_item_id] = ($soldQuantities[$item->menu_item_id] ?? 0) + (int) $item->quantity;
            }
        }
        $recipeUsage = [];
        $recipes = Recipe::with(['menuItem:id,name', 'recipeMaterials.rawMaterial:id,name,sku,base_unit_id', 'recipeMaterials.unit:id,name,symbol'])
            ->whereIn('menu_item_id', array_keys($soldQuantities))->get();
        foreach ($recipes as $recipe) {
            $sold = $soldQuantities[$recipe->menu_item_id] ?? 0;
            foreach ($recipe->recipeMaterials as $ingredient) {
                $material = $ingredient->rawMaterial;
                if (!$material) continue;
                $id = $material->id;
                $usageKey = $id . ':' . $ingredient->unit_id;
                $recipeUsage[$usageKey] ??= [
                    'raw_material_id' => $id,
                    'name' => $material->name,
                    'sku' => $material->sku,
                    'unit' => $ingredient->unit?->symbol ?? $ingredient->unit?->name ?? '',
                    'estimated_quantity' => 0,
                    'menu_items' => [],
                ];
                $recipeUsage[$usageKey]['estimated_quantity'] += (float) $ingredient->quantity * $sold / max(1, (float) $recipe->yield_quantity);
                $recipeUsage[$usageKey]['menu_items'][$recipe->menuItem?->name ?? 'Menu item'] = true;
            }
        }
        $inventoryUsage = collect(array_values($recipeUsage))->map(fn ($usage) => [
            ...$usage,
            'estimated_quantity' => round($usage['estimated_quantity'], 4),
            'menu_items' => implode(', ', array_keys($usage['menu_items'])),
        ])->sortByDesc('estimated_quantity')->values();

        $branchesQuery = Branch::query()->where('status', 'active')->orderBy('name');
        if ($activeBranchId) $branchesQuery->where('id', $activeBranchId);
        $suppliers = Supplier::query()
            ->when($branchId, fn ($query) => $query->where(function ($scope) use ($branchId) {
                $scope->whereDoesntHave('goodsReceivedNotes')
                    ->orWhereHas('goodsReceivedNotes', fn ($grns) => $grns->where('branch_id', $branchId));
            }))
            ->orderBy('company_name')->get([
            'id', 'supplier_code', 'company_name', 'contact_person', 'email', 'phone', 'city', 'district', 'status',
        ]);

        return response()->json([
            'success' => true,
            'filters' => ['from' => $from->toDateString(), 'to' => $to->toDateString(), 'branch_id' => $branchId],
            'branches' => $branchesQuery->get(['id', 'name']),
            'summary' => [
                'orders' => $salesOrders->count(),
                'sales' => round($grossSales, 2),
                'collected' => round($paidTotal, 2),
                'outstanding' => round($balanceDue, 2),
                'discounts' => round($salesOrders->sum(fn ($order) => (float) $order->discount_total), 2),
                'tax' => round($salesOrders->sum(fn ($order) => (float) $order->tax_total), 2),
                'service_charge' => round($salesOrders->sum(fn ($order) => (float) $order->service_charge_total), 2),
                'average_order' => $salesOrders->count() ? round($grossSales / $salesOrders->count(), 2) : 0,
                'payments_count' => $payments->count(),
                'cancelled_orders' => $orders->where('status', 'cancelled')->count(),
            ],
            'daily_sales' => $dailySales,
            'orders' => $orderRows,
            'top_items' => $topItems,
            'customers' => $customers,
            'payments' => $paymentRows,
            'payment_methods' => $paymentMethods,
            'order_statuses' => $statusStats,
            'order_types' => $typeStats,
            'branch_performance' => $branchStats,
            'staff_activity' => $staffStats,
            'table_usage' => $tableStats,
            'suppliers' => $suppliers,
            'supplier_summary' => [
                'total' => $suppliers->count(),
                'active' => $suppliers->where('status', 'active')->count(),
                'inactive' => $suppliers->where('status', 'inactive')->count(),
            ],
            'operations' => [
                'confirmation_to_ready_minutes' => $averageMinutes['confirmation_to_ready'],
                'ready_to_served_minutes' => $averageMinutes['ready_to_served'],
                'delivery_minutes' => $averageMinutes['out_for_delivery_to_delivered'],
            ],
            'inventory_usage' => $inventoryUsage,
        ]);
    }
}
