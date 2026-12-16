<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\MenuItem;
use App\Models\RawMaterial;
use App\Models\Recipe;
use App\Models\Unit;
use Illuminate\Database\Seeder;

class InventoryRecipeSeeder extends Seeder
{
    public function run(): void
    {
        $units = [];
        foreach ([
            ['name' => 'Gram', 'symbol' => 'g', 'unit_type' => 'weight'],
            ['name' => 'Kilogram', 'symbol' => 'kg', 'unit_type' => 'weight', 'base' => 'g', 'factor' => 1000],
            ['name' => 'Milliliter', 'symbol' => 'ml', 'unit_type' => 'volume'],
            ['name' => 'Liter', 'symbol' => 'l', 'unit_type' => 'volume', 'base' => 'ml', 'factor' => 1000],
            ['name' => 'Piece', 'symbol' => 'pc', 'unit_type' => 'count'],
        ] as $unitData) {
            $units[$unitData['symbol']] = Unit::updateOrCreate(['symbol' => $unitData['symbol']], [
                'name' => $unitData['name'],
                'unit_type' => $unitData['unit_type'],
                'base_unit_id' => isset($unitData['base']) ? ($units[$unitData['base']] ?? null) : null,
                'conversion_factor' => $unitData['factor'] ?? 1,
                'is_active' => true,
            ])->id;
        }

        $ingredientData = [
            ['sku' => 'RAW-RICE', 'name' => 'Rice', 'unit' => 'kg', 'cost' => 620],
            ['sku' => 'RAW-CHICKEN', 'name' => 'Chicken', 'unit' => 'kg', 'cost' => 1850],
            ['sku' => 'RAW-SEAFOOD', 'name' => 'Seafood', 'unit' => 'kg', 'cost' => 2800],
            ['sku' => 'RAW-CHEESE', 'name' => 'Cheese', 'unit' => 'kg', 'cost' => 3200],
            ['sku' => 'RAW-ROTI', 'name' => 'Godamba Roti', 'unit' => 'pc', 'cost' => 45],
            ['sku' => 'RAW-NOODLES', 'name' => 'Noodles', 'unit' => 'kg', 'cost' => 760],
            ['sku' => 'RAW-BUN', 'name' => 'Bun', 'unit' => 'pc', 'cost' => 55],
            ['sku' => 'RAW-FISH', 'name' => 'Fish Filling', 'unit' => 'kg', 'cost' => 1600],
            ['sku' => 'RAW-MILK', 'name' => 'Fresh Milk', 'unit' => 'l', 'cost' => 620],
            ['sku' => 'RAW-CHOCOLATE', 'name' => 'Chocolate Syrup', 'unit' => 'l', 'cost' => 1450],
            ['sku' => 'RAW-STRAWBERRY', 'name' => 'Strawberry Syrup', 'unit' => 'l', 'cost' => 1350],
            ['sku' => 'RAW-EGG', 'name' => 'Eggs', 'unit' => 'pc', 'cost' => 70],
        ];
        $materials = [];
        foreach ($ingredientData as $ingredient) {
            $materials[$ingredient['sku']] = RawMaterial::updateOrCreate(['sku' => $ingredient['sku']], [
                'name' => $ingredient['name'],
                'base_unit_id' => $units[$ingredient['unit']],
                'default_unit_cost' => $ingredient['cost'],
                'description' => 'Seed inventory ingredient',
                'is_active' => true,
            ]);
        }
        foreach (Branch::all() as $branch) {
            foreach ($materials as $material) {
                $material->branches()->syncWithoutDetaching([$branch->id => [
                    'unit_cost' => $material->default_unit_cost,
                    'is_active' => true,
                ]]);
            }
        }

        $recipes = [
            'SKU-CHICKEN-KOTTU' => ['instructions' => 'Chop and stir-fry roti with chicken, egg, vegetables and kottu spices.', 'materials' => ['RAW-ROTI' => 3, 'RAW-CHICKEN' => 0.12, 'RAW-EGG' => 1]],
            'SKU-SEAFOOD-KOTTU' => ['instructions' => 'Chop and stir-fry roti with seafood, egg, vegetables and kottu spices.', 'materials' => ['RAW-ROTI' => 3, 'RAW-SEAFOOD' => 0.12, 'RAW-EGG' => 1]],
            'SKU-CHICKEN-FRIED-RICE' => ['instructions' => 'Stir-fry cooked rice with chicken, egg and vegetables.', 'materials' => ['RAW-RICE' => 0.25, 'RAW-CHICKEN' => 0.12, 'RAW-EGG' => 1]],
            'SKU-SEAFOOD-FRIED-RICE' => ['instructions' => 'Stir-fry cooked rice with seafood, egg and vegetables.', 'materials' => ['RAW-RICE' => 0.25, 'RAW-SEAFOOD' => 0.12, 'RAW-EGG' => 1]],
            'SKU-CHICKEN-NOODLES' => ['instructions' => 'Stir-fry noodles with chicken, egg and vegetables.', 'materials' => ['RAW-NOODLES' => 0.2, 'RAW-CHICKEN' => 0.1, 'RAW-EGG' => 1]],
            'SKU-FISH-BUN' => ['instructions' => 'Fill a bun with seasoned fish filling and warm before serving.', 'materials' => ['RAW-BUN' => 1, 'RAW-FISH' => 0.06]],
            'SKU-CHOC-MILKSHAKE' => ['instructions' => 'Blend chilled milk with chocolate syrup and ice cream until smooth.', 'materials' => ['RAW-MILK' => 0.25, 'RAW-CHOCOLATE' => 0.04]],
            'SKU-STRAWBERRY-MILKSHAKE' => ['instructions' => 'Blend chilled milk with strawberry syrup and ice cream until smooth.', 'materials' => ['RAW-MILK' => 0.25, 'RAW-STRAWBERRY' => 0.04]],
        ];
        foreach ($recipes as $sku => $recipeData) {
            $item = MenuItem::where('sku', $sku)->first();
            if (!$item) continue;
            $recipe = Recipe::updateOrCreate(['menu_item_id' => $item->id], [
                'instructions' => $recipeData['instructions'],
                'yield_quantity' => 1,
                'preparation_notes' => 'Quantities listed per menu item serving.',
            ]);
            $displayOrder = 1;
            foreach ($recipeData['materials'] as $materialSku => $quantity) {
                $material = $materials[$materialSku];
                $recipe->materials()->syncWithoutDetaching([$material->id => [
                    'quantity' => $quantity,
                    'unit_id' => $material->base_unit_id,
                    'display_order' => $displayOrder++,
                    'notes' => null,
                ]]);
            }
        }
    }
}
