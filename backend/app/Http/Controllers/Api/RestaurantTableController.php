<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Order;
use App\Models\RestaurantTable;
use App\Http\Requests\StoreRestaurantTableRequest;
use App\Http\Requests\UpdateRestaurantTableRequest;
use App\Support\BranchContext;

class RestaurantTableController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $branchId = BranchContext::id($request);
        $tables = RestaurantTable::query()
            ->when($branchId, fn ($query) => $query->where(fn ($scope) => $scope->whereNull('branch_id')->orWhere('branch_id', $branchId)))
            ->with('branch')
            ->withSum([
            'orders as occupied_seats' => fn ($query) => $query
                ->whereDoesntHave('tables')
                ->where('order_type', 'dine_in')
                ->whereIn('status', Order::TABLE_OCCUPYING_STATUSES)
                ->when($branchId, fn ($orders) => $orders->where('branch_id', $branchId)),
        ], 'seat_count')->latest()->get();
        $assignedSeats = \Illuminate\Support\Facades\DB::table('order_restaurant_table as ort')
            ->join('orders', 'orders.id', '=', 'ort.order_id')
            ->where('orders.order_type', 'dine_in')
            ->whereIn('orders.status', Order::TABLE_OCCUPYING_STATUSES)
            ->when($branchId, fn ($query) => $query->where('orders.branch_id', $branchId))
            ->selectRaw('ort.restaurant_table_id, SUM(ort.seat_count) as occupied_seats')
            ->groupBy('ort.restaurant_table_id')->pluck('occupied_seats', 'restaurant_table_id');
        $tables->each(function (RestaurantTable $table) use ($assignedSeats) {
            $table->setAttribute('assigned_occupied_seats', (int) ($assignedSeats[$table->id] ?? 0));
        });

        return response()->json([
            'success' => true,
            'data' => $tables->each(function (RestaurantTable $table) {
                    $occupiedSeats = (int) ($table->occupied_seats ?? 0) + (int) ($table->assigned_occupied_seats ?? 0);
                    $table->setAttribute('occupied_seats', $occupiedSeats);
                    $isBookable = in_array($table->status, ['available', 'occupied'], true);
                    $table->setAttribute(
                        'available_seats',
                        $isBookable ? max(0, (int) $table->capacity - $occupiedSeats) : 0
                    );
                })
        ]);
    }
    public function show(Request $request,string $id)
    {
        $user = $request->user();

        if (!$user) {
            return response()->json([
                'success' => false,
                'message' => 'Please login first'
            ], 401);
        }

        $branchId = BranchContext::id($request);
        $table = RestaurantTable::query()
            ->when($branchId, fn ($query) => $query->where(fn ($scope) => $scope->whereNull('branch_id')->orWhere('branch_id', $branchId)))
            ->find($id);

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Restaurant table not found'
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data' => $table
        ]);
    }
    public function store(StoreRestaurantTableRequest $request)
    {
        $branchId = BranchContext::id($request);
        if (!$branchId) {
            return response()->json(['success' => false, 'message' => 'Select one branch before creating a table.'], 422);
        }
        $table = RestaurantTable::create([...$request->validated(), 'branch_id' => $branchId]);

        return response()->json([
            'success' => true,
            'message' => 'Restaurant table created successfully',
            'data' => $table
        ], 201);
    }
    public function update(
        UpdateRestaurantTableRequest $request,
        $id
    ) {
        $branchId = BranchContext::id($request);
        $table = BranchContext::isAll($request)
            ? RestaurantTable::whereNull('branch_id')->find($id)
            : ($branchId ? RestaurantTable::where('branch_id', $branchId)->find($id) : null);
        if (!$table && !$branchId && !BranchContext::isAll($request)) {
            return response()->json(['success' => false, 'message' => 'Select a branch before changing a table.'], 422);
        }

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Restaurant table not found'
            ], 404);
        }

        $table->update($request->validated());

        return response()->json([
            'success' => true,
            'message' => 'Restaurant table updated successfully',
            'data' => $table
        ]);
    }
    public function destroy(Request $request, $id)
    {
        $branchId = BranchContext::id($request);
        $table = BranchContext::isAll($request)
            ? RestaurantTable::whereNull('branch_id')->find($id)
            : ($branchId ? RestaurantTable::where('branch_id', $branchId)->find($id) : null);
        if (!$table && !$branchId && !BranchContext::isAll($request)) {
            return response()->json(['success' => false, 'message' => 'Select a branch before changing a table.'], 422);
        }

        if (!$table) {
            return response()->json([
                'success' => false,
                'message' => 'Restaurant table not found'
            ], 404);
        }

        $table->update([
            'is_active' => false
        ]);
        $table->status = 'inactive';
        $table->save();

        $table->delete();

        return response()->json([
            'success' => true,
            'message' => 'Restaurant table deleted successfully'
        ]);
    }
}
