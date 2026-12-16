<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Menu;
use App\Models\MenuItem;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class MenuSeeder extends Seeder
{
    public function run(): void
    {
        $menus = [
            ['code' => 'MENU-ALL-DAY', 'name' => 'All Day Menu', 'menu_type' => 'regular', 'availability_type' => 'all_day', 'service_types' => ['dine_in', 'takeaway', 'delivery'], 'available_days' => [1, 2, 3, 4, 5, 6, 7]],
            ['code' => 'MENU-BREAKFAST', 'name' => 'Breakfast Menu', 'menu_type' => 'regular', 'availability_type' => 'time_range', 'start_time' => '07:00:00', 'end_time' => '11:00:00', 'service_types' => ['dine_in', 'takeaway'], 'available_days' => [1, 2, 3, 4, 5, 6, 7]],
            ['code' => 'MENU-LUNCH', 'name' => 'Lunch Menu', 'menu_type' => 'regular', 'availability_type' => 'time_range', 'start_time' => '11:00:00', 'end_time' => '15:00:00', 'service_types' => ['dine_in', 'takeaway', 'delivery'], 'available_days' => [1, 2, 3, 4, 5, 6, 7]],
            ['code' => 'MENU-KIDS', 'name' => 'Kids Menu', 'menu_type' => 'special', 'availability_type' => 'all_day', 'service_types' => ['dine_in'], 'available_days' => [1, 2, 3, 4, 5, 6, 7]],
            ['code' => 'MENU-WEEKEND', 'name' => 'Weekend Specials', 'menu_type' => 'special', 'availability_type' => 'days', 'service_types' => ['dine_in', 'delivery'], 'available_days' => [6, 7]],
        ];
        $branches = Branch::query()->orderBy('id')->get();
        $items = MenuItem::query()
            ->where('is_active', true)
            ->where('is_available', true)
            ->whereHas('menuCategory', fn ($query) => $query
                ->where('is_active', true)
                ->whereIn('code', [
                    'CAT-KOTTU', 'CAT-FRIED-RICE', 'CAT-NOODLES', 'CAT-BUNS',
                    'CAT-MILKSHAKES', 'CAT-SHORT-EATS', 'CAT-RICE-CURRY', 'CAT-DESSERTS',
                ]))
            ->get();

        foreach ($menus as $menuIndex => $menuData) {
            $menu = Menu::updateOrCreate(['code' => $menuData['code']], [
                ...$menuData,
                'description' => $menuData['name'] . ' selections',
                'display_order' => $menuIndex + 1,
                'is_active' => true,
            ]);
            $menu->branches()->syncWithoutDetaching($branches->mapWithKeys(fn ($branch, $index) => [$branch->id => ['is_active' => true, 'display_order' => $index + 1]])->all());
            DB::table('branch_menu_menu_items')->where('menu_id', $menu->id)->delete();

            foreach ($branches as $branch) {
                $visibleItems = $items->filter(function ($item) use ($menuData, $branch) {
                    $categoryCode = $item->menuCategory?->code;
                    if ($menuData['code'] === 'MENU-BREAKFAST') return in_array($categoryCode, ['CAT-BUNS', 'CAT-MILKSHAKES'], true);
                    if ($menuData['code'] === 'MENU-KIDS') return in_array($categoryCode, ['CAT-BUNS', 'CAT-MILKSHAKES', 'CAT-SHORT-EATS', 'CAT-FRIED-RICE'], true);
                    if ($menuData['code'] === 'MENU-WEEKEND') return in_array($categoryCode, ['CAT-KOTTU', 'CAT-NOODLES', 'CAT-MILKSHAKES', 'CAT-DESSERTS'], true);
                    if ($menuData['code'] === 'MENU-LUNCH') return in_array($categoryCode, ['CAT-KOTTU', 'CAT-FRIED-RICE', 'CAT-NOODLES', 'CAT-BUNS', 'CAT-MILKSHAKES', 'CAT-RICE-CURRY'], true);
                    return true;
                })->values();

                foreach ($visibleItems as $order => $item) {
                    DB::table('branch_menu_menu_items')->updateOrInsert(
                        ['branch_id' => $branch->id, 'menu_id' => $menu->id, 'menu_item_id' => $item->id],
                        ['display_order' => $order + 1],
                    );
                }
            }
        }
    }
}
