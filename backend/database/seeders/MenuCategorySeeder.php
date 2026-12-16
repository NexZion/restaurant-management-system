<?php

namespace Database\Seeders;

use App\Models\MenuCategory;
use Illuminate\Database\Seeder;

class MenuCategorySeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['code' => 'CAT-KOTTU', 'name' => 'Kottu', 'display_order' => 1],
            ['code' => 'CAT-FRIED-RICE', 'name' => 'Fried Rice', 'display_order' => 2],
            ['code' => 'CAT-NOODLES', 'name' => 'Noodles', 'display_order' => 3],
            ['code' => 'CAT-BUNS', 'name' => 'Buns', 'display_order' => 4],
            ['code' => 'CAT-MILKSHAKES', 'name' => 'Milkshakes', 'display_order' => 5],
            ['code' => 'CAT-SHORT-EATS', 'name' => 'Short Eats', 'display_order' => 6],
            ['code' => 'CAT-RICE-CURRY', 'name' => 'Rice & Curry', 'display_order' => 7],
            ['code' => 'CAT-DESSERTS', 'name' => 'Desserts', 'display_order' => 8],
        ] as $category) {
            MenuCategory::updateOrCreate(['code' => $category['code']], [
                ...$category,
                'description' => $category['name'] . ' selections',
                'is_active' => true,
            ]);
        }

        MenuCategory::whereIn('code', [
            'CAT-BREAKFAST', 'CAT-STARTERS', 'CAT-MAINS', 'CAT-PIZZA', 'CAT-BURGERS', 'CAT-DRINKS', 'CAT-SIDES',
        ])->update(['is_active' => false]);
    }
}
