<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\MenuItem;
use Illuminate\Database\Seeder;

class MenuItemSeeder extends Seeder
{
    public function run(): void
    {
        $catalog = [
            ['sku' => 'SKU-CHICKEN-KOTTU', 'name' => 'Chicken Kottu', 'category' => 'CAT-KOTTU', 'price' => 1850, 'cost' => 750, 'prep' => 18],
            ['sku' => 'SKU-CHEESE-KOTTU', 'name' => 'Cheese Kottu', 'category' => 'CAT-KOTTU', 'price' => 2200, 'cost' => 900, 'prep' => 20],
            ['sku' => 'SKU-SEAFOOD-KOTTU', 'name' => 'Seafood Kottu', 'category' => 'CAT-KOTTU', 'price' => 2600, 'cost' => 1200, 'prep' => 24],
            ['sku' => 'SKU-CHICKEN-FRIED-RICE', 'name' => 'Chicken Fried Rice', 'category' => 'CAT-FRIED-RICE', 'price' => 1750, 'cost' => 720, 'prep' => 18],
            ['sku' => 'SKU-SEAFOOD-FRIED-RICE', 'name' => 'Seafood Fried Rice', 'category' => 'CAT-FRIED-RICE', 'price' => 2600, 'cost' => 1200, 'prep' => 22],
            ['sku' => 'SKU-EGG-FRIED-RICE', 'name' => 'Egg Fried Rice', 'category' => 'CAT-FRIED-RICE', 'price' => 1450, 'cost' => 560, 'prep' => 16],
            ['sku' => 'SKU-CHICKEN-NOODLES', 'name' => 'Chicken Noodles', 'category' => 'CAT-NOODLES', 'price' => 1750, 'cost' => 720, 'prep' => 18],
            ['sku' => 'SKU-VEGETABLE-NOODLES', 'name' => 'Vegetable Noodles', 'category' => 'CAT-NOODLES', 'price' => 1400, 'cost' => 520, 'prep' => 15],
            ['sku' => 'SKU-FISH-BUN', 'name' => 'Fish Bun', 'category' => 'CAT-BUNS', 'price' => 250, 'cost' => 90, 'prep' => 3],
            ['sku' => 'SKU-CHICKEN-BUN', 'name' => 'Chicken Bun', 'category' => 'CAT-BUNS', 'price' => 320, 'cost' => 125, 'prep' => 3],
            ['sku' => 'SKU-EGG-BUN', 'name' => 'Egg Bun', 'category' => 'CAT-BUNS', 'price' => 280, 'cost' => 100, 'prep' => 3],
            ['sku' => 'SKU-CHOC-MILKSHAKE', 'name' => 'Chocolate Milkshake', 'category' => 'CAT-MILKSHAKES', 'price' => 950, 'cost' => 340, 'prep' => 5],
            ['sku' => 'SKU-STRAWBERRY-MILKSHAKE', 'name' => 'Strawberry Milkshake', 'category' => 'CAT-MILKSHAKES', 'price' => 950, 'cost' => 340, 'prep' => 5],
            ['sku' => 'SKU-VANILLA-MILKSHAKE', 'name' => 'Vanilla Milkshake', 'category' => 'CAT-MILKSHAKES', 'price' => 900, 'cost' => 320, 'prep' => 5],
            ['sku' => 'SKU-VEGETABLE-ROLL', 'name' => 'Vegetable Roll', 'category' => 'CAT-SHORT-EATS', 'price' => 220, 'cost' => 80, 'prep' => 3],
            ['sku' => 'SKU-CHICKEN-RICE-CURRY', 'name' => 'Chicken Rice & Curry', 'category' => 'CAT-RICE-CURRY', 'price' => 1900, 'cost' => 820, 'prep' => 20],
            ['sku' => 'SKU-WATTALAPPAM', 'name' => 'Wattalappam', 'category' => 'CAT-DESSERTS', 'price' => 550, 'cost' => 180, 'prep' => 2],
        ];

        // Retire the previous generic demo catalog when this seeder is rerun.
        MenuItem::whereIn('sku', [
            'SKU-EGGS-BENEDICT', 'SKU-CHICKEN-WINGS', 'SKU-CHICKEN-RICE', 'SKU-SEAFOOD-RICE',
            'SKU-MARGHERITA', 'SKU-CHICKEN-PIZZA', 'SKU-CHEESE-BURGER', 'SKU-VEGGIE-BURGER',
            'SKU-COLA', 'SKU-FRESH-JUICE', 'SKU-ICED-COFFEE', 'SKU-CHOC-CAKE', 'SKU-ICE-CREAM', 'SKU-FRIES',
        ])->update(['is_active' => false, 'is_available' => false]);

        $branches = Branch::query()->orderBy('id')->get();
        foreach ($catalog as $index => $item) {
            $category = MenuCategory::where('code', $item['category'])->firstOrFail();
            $menuItem = MenuItem::updateOrCreate(['sku' => $item['sku']], [
                'menu_category_id' => $category->id,
                'name' => $item['name'],
                'description' => $item['name'] . ' prepared fresh to order.',
                'base_price' => $item['price'],
                'base_cost' => $item['cost'],
                'preparation_time' => $item['prep'],
                'display_order' => $index + 1,
                'is_active' => true,
                'is_available' => true,
            ]);

            foreach ($branches as $branchIndex => $branch) {
                $available = !($item['sku'] === 'SKU-STRAWBERRY-MILKSHAKE' && $branchIndex === 3);
                $menuItem->branches()->syncWithoutDetaching([$branch->id => [
                    'selling_price' => $branchIndex === 1 ? $item['price'] + 100 : $item['price'],
                    'is_active' => true,
                    'is_available' => $available,
                    'display_order' => $index + 1,
                ]]);
            }
        }
    }
}
