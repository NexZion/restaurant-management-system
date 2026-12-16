<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // User::factory(10)->create();

        $this->call([
            RoleSeeder::class,
            BranchSeeder::class,
            UserSeeder::class,
            MenuCategorySeeder::class,
            MenuItemSeeder::class,
            VariantSeeder::class,
            CustomerSeeder::class,
            SupplierSeeder::class,
            MenuItemImageSeeder::class,
            MenuSeeder::class,
            InventoryRecipeSeeder::class,
            RestaurantTableSeeder::class,
            OrderSeeder::class,
            OrderItemSeeder::class,
            OrderPaymentSeeder::class,
            
        ]);
    }
}
