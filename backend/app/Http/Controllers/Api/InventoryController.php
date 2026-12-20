<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GoodsReceivedNote;
use App\Models\Branch;
use App\Models\InventoryMovement;
use App\Models\InventoryStock;
use App\Models\RawMaterial;
use App\Models\Supplier;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use App\Support\BranchContext;

class InventoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $context = $request->attributes->get('branch_context');
        $branchIds = $context === 'all'
            ? Branch::query()->pluck('id')
            : collect([$this->branchId($request)]);
        $inventory = collect();

        foreach ($branchIds as $branchId) {
            $materials = RawMaterial::with('baseUnit')
                ->whereHas('branches', function ($query) use ($branchId) {
                    $query->where('branches.id', $branchId)->where('branch_raw_materials.is_active', true);
                })
                ->orderBy('name')
                ->get();
            $stocks = InventoryStock::where('branch_id', $branchId)->get()->keyBy('raw_material_id');
            $branchCosts = DB::table('branch_raw_materials')->where('branch_id', $branchId)->get()->keyBy('raw_material_id');
            $branchName = Branch::whereKey($branchId)->value('name');

            $inventory = $inventory->concat($materials->map(function (RawMaterial $material) use ($stocks, $branchCosts, $branchId, $branchName) {
                $stock = $stocks->get($material->id);
                $fallbackCost = $branchCosts->get($material->id)?->unit_cost ?? $material->default_unit_cost;
                $quantity = (float) ($stock?->quantity_on_hand ?? 0);
                $reorderLevel = (float) ($stock?->reorder_level ?? $material->reorder_level ?? 0);
                $unitCost = (float) ($stock?->average_unit_cost ?? $fallbackCost ?? 0);

                return [
                    'branch_id' => $branchId,
                    'branch_name' => $branchName,
                    'raw_material_id' => $material->id,
                    'name' => $material->name,
                    'sku' => $material->sku,
                    'base_unit_id' => $material->base_unit_id,
                    'base_unit' => $material->baseUnit,
                    'quantity_on_hand' => $quantity,
                    'reorder_level' => $reorderLevel,
                    'average_unit_cost' => $unitCost,
                    'stock_value' => round($quantity * $unitCost, 2),
                    'is_low_stock' => $reorderLevel > 0 && $quantity <= $reorderLevel,
                ];
            }));
        }

        return response()->json([
            'success' => true,
            'data' => $inventory->values(),
        ]);
    }

    public function adjust(Request $request): JsonResponse
    {
        $data = $request->validate([
            'branch_id' => 'required|integer|exists:branches,id',
            'raw_material_id' => 'required|integer|exists:raw_materials,id',
            'counted_quantity' => 'required|numeric|min:0',
            'reorder_level' => 'required|numeric|min:0',
            'notes' => 'required|string|max:1000',
        ]);
        $branchId = $this->branchId($request, (int) $data['branch_id']);
        $material = $this->activeBranchMaterial($branchId, (int) $data['raw_material_id']);

        DB::transaction(function () use ($request, $data, $branchId, $material) {
            $stock = InventoryStock::firstOrCreate(
                ['branch_id' => $branchId, 'raw_material_id' => $material->id],
                ['quantity_on_hand' => 0, 'reorder_level' => 0, 'average_unit_cost' => $material->default_unit_cost ?? 0],
            );
            $stock = InventoryStock::whereKey($stock->id)->lockForUpdate()->firstOrFail();
            $oldQuantity = (float) $stock->quantity_on_hand;
            $countedQuantity = (float) $data['counted_quantity'];
            $delta = round($countedQuantity - $oldQuantity, 4);
            $stock->update([
                'quantity_on_hand' => $countedQuantity,
                'reorder_level' => $data['reorder_level'],
            ]);

            if ($delta !== 0.0) {
                InventoryMovement::create([
                    'branch_id' => $branchId,
                    'raw_material_id' => $material->id,
                    'created_by' => $request->user()?->id,
                    'movement_type' => 'adjustment',
                    'quantity_delta' => $delta,
                    'unit_cost' => $stock->average_unit_cost,
                    'reference_type' => 'stock_count',
                    'reference_id' => $stock->id,
                    'notes' => $data['notes'],
                ]);
            }
        });

        return response()->json(['success' => true, 'data' => InventoryStock::with('rawMaterial.baseUnit')->where('branch_id', $branchId)->where('raw_material_id', $material->id)->first()]);
    }

    public function grns(Request $request): JsonResponse
    {
        $query = GoodsReceivedNote::with(['branch', 'supplier', 'items.rawMaterial.baseUnit'])
            ->latest('received_at');

        if (!BranchContext::isAll($request)) {
            $query->where('branch_id', $this->branchId($request));
        }

        return response()->json(['success' => true, 'data' => $query->limit(500)->get()]);
    }

    public function storeGrn(Request $request): JsonResponse
    {
        $data = $request->validate([
            'supplier_id' => 'required|integer|exists:suppliers,id',
            'received_at' => 'required|date',
            'supplier_invoice_number' => 'nullable|string|max:100',
            'discount_amount' => 'nullable|numeric|min:0',
            'discount_type' => 'nullable|in:amount,percentage',
            'discount_value' => 'nullable|numeric|min:0',
            'tax_amount' => 'nullable|numeric|min:0',
            'other_charges_amount' => 'nullable|numeric|min:0',
            'notes' => 'nullable|string|max:5000',
            'items' => 'required|array|min:1',
            'items.*.raw_material_id' => 'required|integer|distinct|exists:raw_materials,id',
            'items.*.quantity' => 'required|numeric|gt:0',
            'items.*.unit_cost' => 'required|numeric|min:0',
        ]);
        $branchId = $this->branchId($request);
        $supplier = Supplier::whereKey($data['supplier_id'])->where('status', 'active')->first();
        if (!$supplier) {
            throw ValidationException::withMessages(['supplier_id' => 'Choose an active supplier.']);
        }
        foreach ($data['items'] as $index => $item) {
            try {
                $this->activeBranchMaterial($branchId, (int) $item['raw_material_id']);
            } catch (ValidationException) {
                throw ValidationException::withMessages(["items.{$index}.raw_material_id" => 'This raw material is not active for the selected branch.']);
            }
        }

        $subtotal = collect($data['items'])->sum(fn ($item) => round((float) $item['quantity'] * (float) $item['unit_cost'], 2));
        $quantityTotal = collect($data['items'])->sum(fn ($item) => (float) $item['quantity']);
        $discountType = $data['discount_type'] ?? 'amount';
        $discountValue = (float) ($data['discount_value'] ?? $data['discount_amount'] ?? 0);
        if ($discountType === 'percentage' && $discountValue > 100) {
            throw ValidationException::withMessages(['discount_value' => 'Percentage discount cannot exceed 100%.']);
        }
        $discountAmount = round($discountType === 'percentage' ? $subtotal * $discountValue / 100 : $discountValue, 2);
        if ($discountAmount > $subtotal) {
            throw ValidationException::withMessages(['discount_amount' => 'Discount cannot exceed the items subtotal.']);
        }
        $taxAmount = round((float) ($data['tax_amount'] ?? 0), 2);
        $otherChargesAmount = round((float) ($data['other_charges_amount'] ?? 0), 2);
        $totalCost = round($subtotal - $discountAmount + $taxAmount + $otherChargesAmount, 2);

        $grn = DB::transaction(function () use ($request, $data, $branchId, $supplier, $subtotal, $quantityTotal, $discountAmount, $taxAmount, $otherChargesAmount, $totalCost) {
            $grn = GoodsReceivedNote::create([
                'branch_id' => $branchId,
                'supplier_id' => $supplier->id,
                'received_by' => $request->user()?->id,
                'received_at' => $data['received_at'],
                'supplier_invoice_number' => $data['supplier_invoice_number'] ?? null,
                'subtotal' => $subtotal,
                'discount_amount' => $discountAmount,
                'discount_type' => $discountType,
                'discount_value' => $discountValue,
                'tax_amount' => $taxAmount,
                'other_charges_amount' => $otherChargesAmount,
                'total_cost' => $totalCost,
                'notes' => $data['notes'] ?? null,
            ]);
            $grn->update(['grn_number' => 'GRN-' . str_pad((string) $grn->id, 6, '0', STR_PAD_LEFT)]);

            foreach ($data['items'] as $item) {
                $quantity = (float) $item['quantity'];
                $unitCost = (float) $item['unit_cost'];
                $lineTotal = round($quantity * $unitCost, 2);
                $allocationBase = $subtotal > 0
                    ? $lineTotal / $subtotal
                    : $quantity / $quantityTotal;
                $landedUnitCost = $quantity > 0
                    ? max(0, $unitCost + (($taxAmount + $otherChargesAmount - $discountAmount) * $allocationBase / $quantity))
                    : $unitCost;
                $grn->items()->create([
                    'raw_material_id' => $item['raw_material_id'],
                    'quantity' => $quantity,
                    'unit_cost' => $unitCost,
                    'line_total' => $lineTotal,
                ]);

                $stock = InventoryStock::firstOrCreate(
                    ['branch_id' => $branchId, 'raw_material_id' => $item['raw_material_id']],
                    ['quantity_on_hand' => 0, 'reorder_level' => 0, 'average_unit_cost' => $landedUnitCost],
                );
                $stock = InventoryStock::whereKey($stock->id)->lockForUpdate()->firstOrFail();
                $oldQuantity = (float) $stock->quantity_on_hand;
                $newQuantity = $oldQuantity + $quantity;
                $newAverageCost = $newQuantity > 0
                    ? (($oldQuantity * (float) $stock->average_unit_cost) + ($quantity * $landedUnitCost)) / $newQuantity
                    : $landedUnitCost;
                $stock->update(['quantity_on_hand' => $newQuantity, 'average_unit_cost' => round($newAverageCost, 4)]);

                InventoryMovement::create([
                    'branch_id' => $branchId,
                    'raw_material_id' => $item['raw_material_id'],
                    'created_by' => $request->user()?->id,
                    'movement_type' => 'receipt',
                    'quantity_delta' => $quantity,
                    'unit_cost' => round($landedUnitCost, 4),
                    'reference_type' => 'goods_received_note',
                    'reference_id' => $grn->id,
                    'notes' => $grn->grn_number,
                ]);
            }

            return $grn->load(['branch', 'supplier', 'items.rawMaterial.baseUnit']);
        });

        return response()->json(['success' => true, 'data' => $grn], 201);
    }

    public function showGrn(Request $request, GoodsReceivedNote $goodsReceivedNote): JsonResponse
    {
        $activeBranch = BranchContext::id($request);
        if ($activeBranch && (int) $activeBranch !== (int) $goodsReceivedNote->branch_id) {
            throw ValidationException::withMessages(['branch_id' => 'You can only view GRNs for your assigned branch.']);
        }

        return response()->json(['success' => true, 'data' => $goodsReceivedNote->load(['branch', 'supplier', 'items.rawMaterial.baseUnit'])]);
    }

    private function branchId(Request $request, ?int $requestedBranchId = null): int
    {
        $context = $request->attributes->get('branch_context');
        $activeBranchId = BranchContext::id($request);
        $branchId = $activeBranchId ?? ($context === 'all' ? $requestedBranchId : null);
        if (!$branchId) {
            throw ValidationException::withMessages(['branch_id' => 'Select a branch.']);
        }
        if ($activeBranchId && $activeBranchId !== $branchId) {
            throw ValidationException::withMessages(['branch_id' => 'Use the active branch context for this operation.']);
        }

        return $branchId;
    }

    private function activeBranchMaterial(int $branchId, int $rawMaterialId): RawMaterial
    {
        $material = RawMaterial::whereKey($rawMaterialId)
            ->whereHas('branches', function ($query) use ($branchId) {
                $query->where('branches.id', $branchId)->where('branch_raw_materials.is_active', true);
            })
            ->first();
        if (!$material) {
            throw ValidationException::withMessages(['raw_material_id' => 'This raw material is not active for the selected branch.']);
        }

        return $material;
    }
}
