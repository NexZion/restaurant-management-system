<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\RawMaterial;
use App\Models\InventoryStock;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use App\Support\BranchContext;

class RawMaterialController extends Controller
{
    public function index(Request $request)
    {
        $query = RawMaterial::with(['baseUnit', 'branches']);
        $branchId = BranchContext::id($request);
        if ($branchId) {
            $query->whereHas('branches', fn ($branchQuery) => $branchQuery->where('branches.id', $branchId));
        }
        return response()->json(['success' => true, 'data' => $query->orderBy('name')->get()]);
    }

    public function store(Request $request)
    {
        $data = $this->validatedData($request);
        $branchAssignments = isset($data['branch_assignments'])
            ? $this->extractBranchAssignments($data)
            : DB::table('branches')->pluck('id')->mapWithKeys(fn ($branchId) => [$branchId => ['unit_cost' => null, 'is_active' => true]])->all();
        $material = DB::transaction(function () use ($data, $branchAssignments) {
            $material = RawMaterial::create($data);
            $material->branches()->sync($branchAssignments);
            foreach (array_keys($branchAssignments) as $branchId) {
                InventoryStock::firstOrCreate(
                    ['branch_id' => $branchId, 'raw_material_id' => $material->id],
                    ['quantity_on_hand' => 0, 'reorder_level' => $material->reorder_level, 'average_unit_cost' => $material->default_unit_cost],
                );
            }
            return $material;
        });
        return response()->json(['success' => true, 'data' => $material->load(['baseUnit', 'branches'])], 201);
    }

    public function show(Request $request, RawMaterial $rawMaterial)
    {
        $this->ensureContextAccess($request, $rawMaterial);
        return response()->json(['success' => true, 'data' => $rawMaterial->load(['baseUnit', 'branches'])]);
    }

    public function update(Request $request, RawMaterial $rawMaterial)
    {
        $this->ensureContextAccess($request, $rawMaterial);
        $data = $this->validatedData($request, $rawMaterial);
        $branchAssignments = isset($data['branch_assignments']) ? $this->extractBranchAssignments($data) : null;
        $branchId = BranchContext::id($request);
        $rawMaterial->update($data);
        if ($branchAssignments !== null) {
            if ($branchId) {
                if (isset($branchAssignments[$branchId])) {
                    $rawMaterial->branches()->syncWithoutDetaching([$branchId => $branchAssignments[$branchId]]);
                } else {
                    $rawMaterial->branches()->detach($branchId);
                }
                $branchAssignments = array_intersect_key($branchAssignments, [$branchId => true]);
            } else {
                $rawMaterial->branches()->sync($branchAssignments);
            }
            foreach (array_keys($branchAssignments) as $assignedBranchId) {
                InventoryStock::firstOrCreate(
                    ['branch_id' => $assignedBranchId, 'raw_material_id' => $rawMaterial->id],
                    ['quantity_on_hand' => 0, 'reorder_level' => $rawMaterial->reorder_level, 'average_unit_cost' => $rawMaterial->default_unit_cost],
                );
            }
        }
        InventoryStock::where('raw_material_id', $rawMaterial->id)
            ->when($branchId, fn ($query) => $query->where('branch_id', $branchId))
            ->update(['reorder_level' => $rawMaterial->reorder_level]);
        return response()->json(['success' => true, 'data' => $rawMaterial->load(['baseUnit', 'branches'])]);
    }

    public function destroy(Request $request, RawMaterial $rawMaterial)
    {
        $this->ensureContextAccess($request, $rawMaterial);
        if ($branchId = BranchContext::id($request)) {
            $rawMaterial->branches()->detach($branchId);
            return response()->json(['success' => true, 'message' => 'Raw material removed from the selected branch.']);
        }
        $rawMaterial->delete();
        return response()->json(['success' => true]);
    }

    private function ensureContextAccess(Request $request, RawMaterial $rawMaterial): void
    {
        $branchId = BranchContext::id($request);
        abort_unless(!$branchId || $rawMaterial->branches()->where('branches.id', $branchId)->exists(), 404);
    }

    private function validatedData(Request $request, ?RawMaterial $material = null): array
    {
        $skuRule = 'required|string|max:80|unique:raw_materials,sku' . ($material ? ',' . $material->id : '');
        $data = $request->validate([
            'name' => 'required|string|max:200',
            'sku' => $skuRule,
            'description' => 'nullable|string',
            'base_unit_id' => 'required|exists:units,id',
            'default_unit_cost' => 'required|numeric|min:0',
            'reorder_level' => 'required|numeric|min:0',
            'is_active' => 'required|boolean',
            'branch_assignments' => 'sometimes|array|min:1',
            'branch_assignments.*.branch_id' => 'required|integer|distinct|exists:branches,id',
            'branch_assignments.*.unit_cost' => 'nullable|numeric|min:0',
            'branch_assignments.*.is_active' => 'required|boolean',
        ]);
        return $data;
    }

    private function extractBranchAssignments(array &$data): array
    {
        $assignments = collect($data['branch_assignments'])->mapWithKeys(function ($assignment) {
            $branchId = $assignment['branch_id'];
            unset($assignment['branch_id']);
            return [$branchId => $assignment];
        })->all();
        unset($data['branch_assignments']);
        return $assignments;
    }
}
