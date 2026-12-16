<?php

namespace Database\Seeders;

use App\Models\Role;
use Illuminate\Database\Seeder;

class RoleSeeder extends Seeder
{
    public function run(): void
    {
        foreach ([
            ['name' => 'Admin', 'access_level' => 100, 'description' => 'Full access to all system features and settings'],
            ['name' => 'Manager', 'access_level' => 80, 'description' => 'Branch operations, staff, catalog, and reports'],
            ['name' => 'Cashier', 'access_level' => 60, 'description' => 'Orders, bills, and split payments'],
            ['name' => 'Kitchen', 'access_level' => 50, 'description' => 'Kitchen order preparation workflow'],
            ['name' => 'Waiter', 'access_level' => 40, 'description' => 'Dining tables and customer orders'],
        ] as $role) {
            Role::updateOrCreate(['name' => $role['name']], $role);
        }
    }
}
