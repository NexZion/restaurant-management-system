<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\RestaurantTable;
use Illuminate\Database\Seeder;

class RestaurantTableSeeder extends Seeder
{
    public function run(): void
    {
        $tablesByBranch = [
            'HQ-001' => [
                ['T-01', 2, 'normal', 'Ground Floor', 'available'],
                ['T-02', 2, 'normal', 'Ground Floor', 'available'],
                ['T-03', 4, 'normal', 'Ground Floor', 'available'],
                ['T-04', 4, 'normal', 'Ground Floor', 'available'],
                ['T-05', 4, 'normal', 'Ground Floor', 'available'],
                ['T-06', 6, 'family', 'Ground Floor', 'available'],
                ['T-07', 6, 'family', 'First Floor', 'available'],
                ['T-08', 8, 'family', 'First Floor', 'available'],
                ['T-09', 2, 'outdoor', 'Garden', 'available'],
                ['T-10', 4, 'outdoor', 'Garden', 'available'],
                ['T-11', 4, 'vip', 'VIP Area', 'available'],
                ['T-12', 8, 'vip', 'VIP Area', 'available'],
                ['T-13', 2, 'normal', 'Ground Floor', 'reserved'],
                ['T-14', 4, 'normal', 'First Floor', 'out_of_service'],
            ],
            'COL-002' => [
                ['C-01', 2, 'normal', 'Main Dining', 'available'],
                ['C-02', 2, 'normal', 'Main Dining', 'available'],
                ['C-03', 4, 'normal', 'Main Dining', 'available'],
                ['C-04', 4, 'normal', 'Main Dining', 'available'],
                ['C-05', 6, 'family', 'Upper Floor', 'available'],
                ['C-06', 8, 'family', 'Upper Floor', 'available'],
                ['C-07', 4, 'vip', 'Private Room', 'available'],
                ['C-08', 6, 'vip', 'Private Room', 'available'],
            ],
            'KAN-003' => [
                ['K-01', 2, 'normal', 'Main Hall', 'available'],
                ['K-02', 2, 'normal', 'Main Hall', 'available'],
                ['K-03', 4, 'normal', 'Main Hall', 'available'],
                ['K-04', 4, 'normal', 'Main Hall', 'available'],
                ['K-05', 6, 'family', 'Garden', 'available'],
                ['K-06', 8, 'family', 'Garden', 'available'],
                ['K-07', 4, 'outdoor', 'Terrace', 'available'],
                ['K-08', 4, 'vip', 'Private Room', 'available'],
            ],
            'GAL-004' => [
                ['G-01', 2, 'normal', 'Cafe Floor', 'available'],
                ['G-02', 2, 'normal', 'Cafe Floor', 'available'],
                ['G-03', 4, 'normal', 'Cafe Floor', 'available'],
                ['G-04', 4, 'outdoor', 'Ocean Terrace', 'available'],
                ['G-05', 6, 'family', 'Ocean Terrace', 'available'],
                ['G-06', 4, 'vip', 'Window Seating', 'available'],
            ],
        ];

        foreach ($tablesByBranch as $branchCode => $tables) {
            $branch = Branch::query()->where('code', $branchCode)->first();
            if (!$branch) {
                continue;
            }

            foreach ($tables as [$number, $capacity, $type, $section, $status]) {
                $attributes = [
                    'branch_id' => $branch->id,
                    'capacity' => $capacity,
                    'table_type' => $type,
                    'section' => $section,
                    'status' => $status,
                ];

                // Adopt the original unassigned demo tables into Headquarters on existing databases.
                $legacyTable = $branchCode === 'HQ-001'
                    ? RestaurantTable::query()
                        ->whereNull('branch_id')
                        ->where('table_number', $number)
                        ->first()
                    : null;

                if ($legacyTable) {
                    $legacyTable->update($attributes);
                    continue;
                }

                RestaurantTable::updateOrCreate(
                    ['branch_id' => $branch->id, 'table_number' => $number],
                    $attributes,
                );
            }
        }
    }
}
