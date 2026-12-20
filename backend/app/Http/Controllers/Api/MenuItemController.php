<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\MenuItem;
use App\Models\MenuCategory;
use Illuminate\Http\Request;
use App\Http\Requests\StoreMenuItemRequest;
use App\Http\Requests\UpdateMenuItemRequest;
use App\Http\Resources\MenuItemListResource;
use Illuminate\Validation\ValidationException;
use App\Support\BranchContext;

class MenuItemController extends Controller
{
    public function index(Request $request)
    {
        $menuItems = MenuItem::query()
            ->when(BranchContext::id($request), fn ($query, $branchId) => $query->whereHas('branches', fn ($branches) => $branches->where('branches.id', $branchId)))
            ->with([
            'menuCategory',
            'images',
            'branches',
            'menus',
            'branchVariantAvailabilities',
            'variantOptions.variant',
        ])->get();

        return response()->json([
            'success' => true,
            'data' => MenuItemListResource::collection($menuItems)
        ]);
    }

    public function store(StoreMenuItemRequest $request)
    {
        $data = $request->validated();
        $assignments = collect($data['branch_assignments'] ?? [])->mapWithKeys(function ($assignment) {
            $branchId = $assignment['branch_id'];
            unset($assignment['branch_id']);
            return [$branchId => $assignment];
        })->all();
        $variantAssignments = $this->variantAssignments($data['variant_option_assignments'] ?? []);
        $hasBranchAssignments = array_key_exists('branch_assignments', $data);
        $this->ensureCategoryActive($data['menu_category_id']);
        unset($data['branch_assignments'], $data['variant_option_assignments']);
        $item = MenuItem::create($data);
        if ($hasBranchAssignments) {
            $item->branches()->sync($assignments);
        }
        $item->variantOptions()->sync($variantAssignments);
        $item->branchVariantAvailabilities()
            ->whereNotIn('variant_option_id', array_keys($variantAssignments))
            ->delete();
        $item->load(['menuCategory', 'branches', 'menus', 'branchVariantAvailabilities', 'images', 'variantOptions.variant']);

        return response()->json([
            'success' => true,
            'message' => 'Menu item created successfully',
            'data' => $item
        ], 201);
    }

    public function show(Request $request, $id)
    {
        $item = MenuItem::with([
            'menuCategory',
            'images',
            'branches',
            'menus',
            'branchVariantAvailabilities',
            'variantOptions.variant',

        ])->when(BranchContext::id($request), fn ($query, $branchId) => $query->whereHas('branches', fn ($branches) => $branches->where('branches.id', $branchId)))->find($id);

        if (!$item) {

            return response()->json([
                'success' => false,
                'message' => 'Menu item not found'
            ], 404);
        }

        return response()->json([
            'success' => true,
            'data' => $item
        ]);
    }

    public function update(UpdateMenuItemRequest $request, $id)
    {
        $branchId = BranchContext::id($request);
        $item = MenuItem::query()
            ->when($branchId, fn ($query) => $query->whereHas('branches', fn ($branches) => $branches->where('branches.id', $branchId)))
            ->find($id);

        if (!$item) {

            return response()->json([
                'success' => false,
                'message' => 'Menu item not found'
            ], 404);
        }

        $data = $request->validated();
        $assignments = collect($data['branch_assignments'] ?? [])->mapWithKeys(function ($assignment) {
            $branchId = $assignment['branch_id'];
            unset($assignment['branch_id']);
            return [$branchId => $assignment];
        })->all();
        $variantAssignments = $this->variantAssignments($data['variant_option_assignments'] ?? []);
        $hasBranchAssignments = array_key_exists('branch_assignments', $data);
        $this->ensureCategoryActive($data['menu_category_id']);
        unset($data['branch_assignments'], $data['variant_option_assignments']);
        $item->update($data);
        if ($hasBranchAssignments) {
            if ($branchId) {
                if (isset($assignments[$branchId])) {
                    $item->branches()->syncWithoutDetaching([$branchId => $assignments[$branchId]]);
                } else {
                    $item->branches()->detach($branchId);
                }
            } else {
                $item->branches()->sync($assignments);
            }
        }
        $item->variantOptions()->sync($variantAssignments);
        $item->branchVariantAvailabilities()
            ->whereNotIn('variant_option_id', array_keys($variantAssignments))
            ->delete();
        $item->load(['menuCategory', 'branches', 'menus', 'branchVariantAvailabilities', 'images', 'variantOptions.variant']);

        return response()->json([
            'success' => true,
            'message' => 'Menu item updated successfully',
            'data' => $item
        ]);
    }

    public function destroy(Request $request, $id)
    {
        $branchId = BranchContext::id($request);
        $item = MenuItem::query()
            ->when($branchId, fn ($query) => $query->whereHas('branches', fn ($branches) => $branches->where('branches.id', $branchId)))
            ->find($id);

        if (!$item) {

            return response()->json([
                'success' => false,
                'message' => 'Menu item not found'
            ], 404);
        }

        if ($branchId) {
            $item->branches()->detach($branchId);
            \App\Models\BranchMenuItemVariantOption::where('branch_id', $branchId)->where('menu_item_id', $item->id)->delete();
            return response()->json(['success' => true, 'message' => 'Menu item removed from the selected branch.']);
        }

        $item->delete();

        return response()->json([
            'success' => true,
            'message' => 'Menu item deleted successfully'
        ]);
    }

    private function ensureCategoryActive(int|string $categoryId): void
    {
        $category = MenuCategory::find($categoryId);
        if (!$category || !$category->is_active) {
            throw ValidationException::withMessages([
                'menu_category_id' => 'The selected category must be active.',
            ]);
        }
    }

    private function variantAssignments(array $assignments): array
    {
        return collect($assignments)->mapWithKeys(function ($assignment) {
            $id = $assignment['variant_option_id'];
            unset($assignment['variant_option_id']);
            return [$id => $assignment];
        })->all();
    }
}
