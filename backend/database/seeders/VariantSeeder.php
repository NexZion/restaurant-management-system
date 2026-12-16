<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\MenuItem;
use App\Models\Variant;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class VariantSeeder extends Seeder
{
    public function run(): void
    {
        $definitions = [
            ['name' => 'Milkshake Size', 'code' => 'MILKSHAKE_SIZE', 'selection_type' => 'single', 'min_select' => 1, 'max_select' => 1, 'items' => ['SKU-CHOC-MILKSHAKE', 'SKU-STRAWBERRY-MILKSHAKE', 'SKU-VANILLA-MILKSHAKE'], 'options' => [['Regular', 'SHAKE_REGULAR', 0], ['Large', 'SHAKE_LARGE', 250], ['Extra Large', 'SHAKE_XL', 400]]],
            ['name' => 'Kottu Spice Level', 'code' => 'KOTTU_SPICE', 'selection_type' => 'single', 'min_select' => 1, 'max_select' => 1, 'items' => ['SKU-CHICKEN-KOTTU', 'SKU-CHEESE-KOTTU', 'SKU-SEAFOOD-KOTTU'], 'options' => [['Mild', 'KOTTU_MILD', 0], ['Medium', 'KOTTU_MEDIUM', 0], ['Hot', 'KOTTU_HOT', 0]]],
            ['name' => 'Kottu Add-ons', 'code' => 'KOTTU_ADDONS', 'selection_type' => 'multiple', 'min_select' => 0, 'max_select' => 3, 'items' => ['SKU-CHICKEN-KOTTU', 'SKU-CHEESE-KOTTU', 'SKU-SEAFOOD-KOTTU'], 'options' => [['Extra Cheese', 'KOTTU_EXTRA_CHEESE', 250], ['Extra Egg', 'KOTTU_EXTRA_EGG', 180], ['Extra Chicken', 'KOTTU_EXTRA_CHICKEN', 400]]],
            ['name' => 'Noodle Add-ons', 'code' => 'NOODLE_ADDONS', 'selection_type' => 'multiple', 'min_select' => 0, 'max_select' => 2, 'items' => ['SKU-CHICKEN-NOODLES', 'SKU-VEGETABLE-NOODLES'], 'options' => [['Extra Egg', 'NOODLE_EXTRA_EGG', 180], ['Extra Vegetables', 'NOODLE_EXTRA_VEG', 150], ['Extra Chicken', 'NOODLE_EXTRA_CHICKEN', 350]]],
            ['name' => 'Fried Rice Portion', 'code' => 'FRIED_RICE_PORTION', 'selection_type' => 'single', 'min_select' => 1, 'max_select' => 1, 'items' => ['SKU-CHICKEN-FRIED-RICE', 'SKU-SEAFOOD-FRIED-RICE', 'SKU-EGG-FRIED-RICE'], 'options' => [['Regular', 'RICE_REGULAR', 0], ['Large', 'RICE_LARGE', 500]]],
        ];
        $branches = Branch::query()->orderBy('id')->get();
        $seedSkus = collect($definitions)->flatMap(fn ($definition) => $definition['items'])->unique();
        MenuItem::whereIn('sku', $seedSkus)->get()->each(fn (MenuItem $item) => $item->variantOptions()->sync([]));

        foreach ($definitions as $definition) {
            $variant = Variant::updateOrCreate(['code' => $definition['code']], [
                'name' => $definition['name'],
                'selection_type' => $definition['selection_type'],
                'min_select' => $definition['min_select'],
                'max_select' => $definition['max_select'],
                'is_active' => true,
            ]);
            $options = [];
            foreach ($definition['options'] as $index => [$name, $code, $price]) {
                $options[] = $variant->options()->updateOrCreate(['code' => $code], [
                    'name' => $name,
                    'default_additional_price' => $price,
                    'is_active' => true,
                    'display_order' => $index + 1,
                ]);
            }

            foreach ($definition['items'] as $sku) {
                $item = MenuItem::where('sku', $sku)->first();
                if (!$item) continue;
                foreach ($options as $index => $option) {
                    $item->variantOptions()->syncWithoutDetaching([$option->id => [
                        'additional_price' => $option->default_additional_price,
                        'is_default' => $index === 0 && $definition['min_select'] > 0,
                        'is_active' => true,
                        'display_order' => $index + 1,
                    ]]);
                    foreach ($branches as $branchIndex => $branch) {
                        DB::table('branch_menu_item_variant_options')->updateOrInsert(
                            ['branch_id' => $branch->id, 'menu_item_id' => $item->id, 'variant_option_id' => $option->id],
                            ['is_available' => !($branchIndex === 3 && $option->code === 'KOTTU_HOT')],
                        );
                    }
                }
            }
        }
    }
}
