<?php

namespace Database\Seeders;

use App\Models\Supplier;
use Illuminate\Database\Seeder;

class SupplierSeeder extends Seeder
{
    public function run(): void
    {
        $suppliers = [
            [
                'supplier_code' => 'SUP-000001',
                'company_name' => 'Ceylon Fresh Produce',
                'contact_person' => 'Amal Perera',
                'email' => 'sales@ceylonfresh.example.test',
                'phone' => '+94112345671',
                'whatsapp' => '+94771234567',
                'tax_number' => 'TIN-100001',
                'address_line1' => '18 Market Street',
                'city' => 'Colombo',
                'district' => 'Colombo',
                'postal_code' => '00100',
                'payment_terms' => 'Due on delivery',
                'notes' => 'Daily vegetables, fruits, and herbs.',
                'status' => 'active',
            ],
            [
                'supplier_code' => 'SUP-000002',
                'company_name' => 'Islandwide Seafood Traders',
                'contact_person' => 'Shalini Fernando',
                'email' => 'orders@islandwideseafood.example.test',
                'phone' => '+94912223344',
                'whatsapp' => '+94772223344',
                'tax_number' => 'TIN-100002',
                'address_line1' => '42 Harbour Road',
                'city' => 'Galle',
                'district' => 'Galle',
                'postal_code' => '80000',
                'payment_terms' => 'Net 7 days',
                'notes' => 'Fresh fish and seafood deliveries, six days a week.',
                'status' => 'active',
            ],
            [
                'supplier_code' => 'SUP-000003',
                'company_name' => 'Highland Dairy Products',
                'contact_person' => 'Ruwan Jayasinghe',
                'email' => 'supply@highlanddairy.example.test',
                'phone' => '+94812223355',
                'whatsapp' => '+94772223355',
                'tax_number' => 'TIN-100003',
                'address_line1' => '7 Peradeniya Road',
                'city' => 'Kandy',
                'district' => 'Kandy',
                'postal_code' => '20000',
                'payment_terms' => 'Net 14 days',
                'notes' => 'Milk, cheese, butter, and yoghurt.',
                'status' => 'active',
            ],
            [
                'supplier_code' => 'SUP-000004',
                'company_name' => 'Lanka Pantry Wholesale',
                'contact_person' => 'Nadeesha Silva',
                'email' => 'wholesale@lankapantry.example.test',
                'phone' => '+94114567890',
                'whatsapp' => '+94774567890',
                'tax_number' => 'TIN-100004',
                'address_line1' => '105 Main Street',
                'city' => 'Negombo',
                'district' => 'Gampaha',
                'postal_code' => '11500',
                'payment_terms' => 'Net 30 days',
                'notes' => 'Dry goods, spices, rice, and cooking oil.',
                'status' => 'active',
            ],
            [
                'supplier_code' => 'SUP-000005',
                'company_name' => 'Prime Food Packaging',
                'contact_person' => 'Kasun Wijeratne',
                'email' => 'hello@primepackaging.example.test',
                'phone' => '+94115678901',
                'whatsapp' => null,
                'tax_number' => null,
                'address_line1' => '23 Industrial Estate',
                'city' => 'Colombo',
                'district' => 'Colombo',
                'postal_code' => '01000',
                'payment_terms' => 'Net 14 days',
                'notes' => 'Takeaway containers, cups, and paper bags.',
                'status' => 'inactive',
            ],
        ];

        foreach ($suppliers as $supplier) {
            $record = Supplier::withTrashed()->updateOrCreate(
                ['supplier_code' => $supplier['supplier_code']],
                $supplier,
            );
            if ($record->trashed()) $record->restore();
        }
    }
}
