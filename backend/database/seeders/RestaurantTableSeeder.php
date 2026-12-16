<?php

namespace Database\Seeders;

use App\Models\RestaurantTable;
use Illuminate\Database\Seeder;

class RestaurantTableSeeder extends Seeder
{
    public function run(): void
    {
        $tables = [
            ['T-01', 2, 'standard', 'Ground Floor', 'available'], ['T-02', 2, 'standard', 'Ground Floor', 'available'],
            ['T-03', 4, 'standard', 'Ground Floor', 'available'], ['T-04', 4, 'standard', 'Ground Floor', 'available'],
            ['T-05', 4, 'window', 'Ground Floor', 'available'], ['T-06', 6, 'family', 'Ground Floor', 'available'],
            ['T-07', 6, 'family', 'First Floor', 'available'], ['T-08', 8, 'family', 'First Floor', 'available'],
            ['T-09', 2, 'outdoor', 'Garden', 'available'], ['T-10', 4, 'outdoor', 'Garden', 'available'],
            ['T-11', 4, 'vip', 'VIP Area', 'available'], ['T-12', 8, 'vip', 'VIP Area', 'available'],
            ['T-13', 2, 'standard', 'Ground Floor', 'reserved'], ['T-14', 4, 'standard', 'First Floor', 'maintenance'],
        ];
        foreach ($tables as [$number, $capacity, $type, $section, $status]) {
            RestaurantTable::updateOrCreate(['table_number' => $number], [
                'capacity' => $capacity,
                'table_type' => $type,
                'section' => $section,
                'status' => $status,
            ]);
        }
    }
}
