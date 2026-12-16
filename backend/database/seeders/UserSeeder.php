<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\Role;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends Seeder
{
    public function run(): void
    {
        $branchIds = Branch::query()->orderBy('id')->pluck('id')->values();
        $roles = ['admin' => 'Admin', 'manager' => 'Manager', 'cashier' => 'Cashier', 'kitchen' => 'Kitchen', 'waiter' => 'Waiter'];

        foreach ($roles as $username => $roleName) {
            $role = Role::where('name', $roleName)->firstOrFail();
            User::updateOrCreate(['username' => $username], [
                'name' => ucfirst($username),
                'email' => $username . '@example.test',
                'phone' => '077123456' . array_search($username, array_keys($roles), true),
                'whatsapp' => '9477123456' . array_search($username, array_keys($roles), true),
                'password' => Hash::make('123456'),
                'role_id' => $role->id,
                'branch_id' => $branchIds->get(array_search($username, array_keys($roles), true) % max(1, $branchIds->count())),
                'pin' => str_pad((string) (1111 + array_search($username, array_keys($roles), true)), 4, '0', STR_PAD_LEFT),
                'dob' => '1995-01-01',
                'address' => 'Sri Lanka',
                'status' => 'active',
                'failed_attempts' => 0,
                'is_locked' => false,
            ]);
        }
    }
}
