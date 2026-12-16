<?php

namespace Database\Seeders;

use App\Models\Customer;
use Illuminate\Database\Seeder;

class CustomerSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['CUS-000001', 'Nimal', 'Perera', 'regular', 'Colombo', 'active', 'nic'],
            ['CUS-000002', 'Amara', 'Silva', 'vip', 'Kandy', 'active', 'passport'],
            ['CUS-000003', 'Kasun', 'Fernando', 'corporate', 'Galle', 'active', 'nic'],
            ['CUS-000004', 'Sajani', 'Jayasinghe', 'regular', 'Negombo', 'inactive', 'passport'],
            ['CUS-000005', 'Ravi', 'Kumar', 'vip', 'Colombo', 'active', 'nic'],
        ] as $index => [$code, $first, $last, $type, $city, $status, $idType]) {
            Customer::updateOrCreate(['customer_code' => $code], [
                'first_name' => $first,
                'last_name' => $last,
                'email' => 'customer' . ($index + 1) . '@example.test',
                'phone' => '071234560' . ($index + 1),
                'whatsapp' => '9471234560' . ($index + 1),
                'address_line1' => ($index + 1) . ' Lake Road',
                'city' => $city,
                'district' => $city,
                'state' => match ($city) { 'Kandy' => 'Central', 'Galle' => 'Southern', default => 'Western' },
                'customer_type' => $type,
                'loyalty_points' => $index * 250,
                'total_spend' => $index * 12500,
                'receipt_count' => $index * 3,
                'last_visited_at' => now()->subDays($index * 4),
                'id_number' => '199' . str_pad((string) ($index + 1), 9, '0', STR_PAD_LEFT),
                'id_type' => $idType,
                'status' => $status,
                'is_active' => $status === 'active',
            ]);
        }
    }
}
