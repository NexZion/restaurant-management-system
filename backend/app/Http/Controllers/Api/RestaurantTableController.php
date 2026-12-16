<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use App\Models\Order;
use App\Models\RestaurantTable;
use App\Http\Requests\StoreRestaurantTableRequest;
use App\Http\Requests\UpdateRestaurantTableRequest;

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

        if ((int) ($user->role?->access_level ?? 0) < 40) {
            return response()->json([
                'success' => false,
                'message' => 'You do not have permission to view tables'
            ], 403);
        }

        $tables = RestaurantTable::withSum([
            'orders as occupied_seats' => fn ($query) => $query
                ->whereDoesntHave('tables')
                ->where('order_type', 'dine_in')
                ->whereIn('status', Order::TABLE_OCCUPYING_STATUSES),
        ], 'seat_count')->latest()->get();
        $assignedSeats = \Illuminate\Support\Facades\DB::table('order_restaurant_table as ort')
            ->join('orders', 'orders.id', '=', 'ort.order_id')
            ->where('orders.order_type', 'dine_in')
            ->whereIn('orders.status', Order::TABLE_OCCUPYING_STATUSES)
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

        if (!in_array($user->role_id, [1, 2])) {
            return response()->json([
                'success' => false,
                'message' => 'Only Admin or Manager can view tables'
            ], 403);
        }

        $table = RestaurantTable::find($id);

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
        $user = $request->user();

        if (!in_array($user->role_id, [1, 2])) {
            return response()->json([
                'success' => false,
                'message' => 'Only Admin or Manager can create tables'
            ], 403);
        }

        $table = RestaurantTable::create($request->validated());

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
        $user = $request->user();

        if (!in_array($user->role_id, [1, 2])) {
            return response()->json([
                'success' => false,
                'message' => 'Only Admin or Manager can update tables'
            ], 403);
        }

        $table = RestaurantTable::find($id);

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
        $user = $request->user();

        if (!in_array($user->role_id, [1, 2])) {
            return response()->json([
                'success' => false,
                'message' => 'Only Admin or Manager can delete tables'
            ], 403);
        }

        $table = RestaurantTable::find($id);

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
