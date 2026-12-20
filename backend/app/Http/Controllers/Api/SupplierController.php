<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Supplier;
use App\Support\BranchContext;
use Illuminate\Http\Request;

class SupplierController extends Controller
{
    public function index(Request $request)
    {
        $query = Supplier::query();
        $query->when(BranchContext::id($request), fn ($builder, $branchId) => $builder->where(function ($scope) use ($branchId) {
            $scope->whereDoesntHave('goodsReceivedNotes')
                ->orWhereHas('goodsReceivedNotes', fn ($grns) => $grns->where('branch_id', $branchId));
        }));
        if ($request->filled('search')) {
            $search = $request->string('search')->toString();
            $query->where(function ($builder) use ($search) {
                $builder->where('supplier_code', 'like', "%{$search}%")
                    ->orWhere('company_name', 'like', "%{$search}%")
                    ->orWhere('contact_person', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
        }
        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }

        return response()->json([
            'success' => true,
            'data' => $query->orderBy('company_name')->get(),
        ]);
    }

    public function store(Request $request)
    {
        $data = $this->validatedData($request);
        $data['supplier_code'] = Supplier::generateSupplierCode();
        $supplier = Supplier::create($data);

        return response()->json(['success' => true, 'data' => $supplier], 201);
    }

    public function show(Request $request, Supplier $supplier)
    {
        abort_unless(!BranchContext::id($request) || !$supplier->goodsReceivedNotes()->exists() || $supplier->goodsReceivedNotes()->where('branch_id', BranchContext::id($request))->exists(), 404);
        return response()->json(['success' => true, 'data' => $supplier]);
    }

    public function update(Request $request, Supplier $supplier)
    {
        abort_unless(!BranchContext::id($request) || !$supplier->goodsReceivedNotes()->exists() || $supplier->goodsReceivedNotes()->where('branch_id', BranchContext::id($request))->exists(), 404);
        $supplier->update($this->validatedData($request));
        return response()->json(['success' => true, 'data' => $supplier->fresh()]);
    }

    public function destroy(Request $request, Supplier $supplier)
    {
        abort_unless(!BranchContext::id($request) || !$supplier->goodsReceivedNotes()->exists() || $supplier->goodsReceivedNotes()->where('branch_id', BranchContext::id($request))->exists(), 404);
        $supplier->delete();
        return response()->json(['success' => true]);
    }

    private function validatedData(Request $request): array
    {
        return $request->validate([
            'company_name' => 'required|string|max:255',
            'contact_person' => 'nullable|string|max:255',
            'email' => 'nullable|email|max:255',
            'phone' => 'nullable|string|max:30',
            'whatsapp' => 'nullable|string|max:30',
            'tax_number' => 'nullable|string|max:100',
            'address_line1' => 'nullable|string|max:255',
            'address_line2' => 'nullable|string|max:255',
            'city' => 'nullable|string|max:100',
            'district' => 'nullable|string|max:100',
            'postal_code' => 'nullable|string|max:30',
            'payment_terms' => 'nullable|string|max:100',
            'notes' => 'nullable|string|max:5000',
            'status' => 'required|in:active,inactive',
        ]);
    }
}
