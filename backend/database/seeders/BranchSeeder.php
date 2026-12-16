<?php

namespace Database\Seeders;

use App\Models\Branch;
use Illuminate\Database\Seeder;

class BranchSeeder extends Seeder
{
    public function run(): void
    {
        $branches = [
            ['code' => 'HQ-001', 'name' => 'Headquarters', 'slug' => 'headquarters', 'city' => 'Colombo', 'branch_type' => 'restaurant', 'has_dining' => true, 'has_rooms' => false, 'has_delivery' => true],
            ['code' => 'COL-002', 'name' => 'Colombo Fort', 'slug' => 'colombo-fort', 'city' => 'Colombo', 'branch_type' => 'restaurant', 'has_dining' => true, 'has_rooms' => true, 'has_delivery' => true],
            ['code' => 'KAN-003', 'name' => 'Kandy Central', 'slug' => 'kandy-central', 'city' => 'Kandy', 'branch_type' => 'restaurant', 'has_dining' => true, 'has_rooms' => false, 'has_delivery' => true],
            ['code' => 'GAL-004', 'name' => 'Galle Bay', 'slug' => 'galle-bay', 'city' => 'Galle', 'branch_type' => 'cafe', 'has_dining' => true, 'has_rooms' => false, 'has_delivery' => false],
            ['code' => 'NEG-005', 'name' => 'Negombo Express', 'slug' => 'negombo-express', 'city' => 'Negombo', 'branch_type' => 'cafe', 'has_dining' => false, 'has_rooms' => false, 'has_delivery' => true],
        ];

        foreach ($branches as $index => $branch) {
            Branch::updateOrCreate(['code' => $branch['code']], [
                ...$branch,
                'address_line1' => ($index + 10) . ' Main Street',
                'state_province' => match ($branch['city']) { 'Kandy' => 'Central', 'Galle' => 'Southern', default => 'Western' },
                'country' => 'Sri Lanka',
                'phone' => '01123456' . str_pad((string) ($index + 10), 2, '0', STR_PAD_LEFT),
                'email' => strtolower($branch['slug']) . '@example.test',
                'opening_time' => '08:00:00',
                'closing_time' => '23:00:00',
                'timezone' => 'Asia/Colombo',
                'status' => 'active',
            ]);
        }
    }
}
