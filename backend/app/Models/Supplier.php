<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Supplier extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'supplier_code',
        'company_name',
        'contact_person',
        'email',
        'phone',
        'whatsapp',
        'tax_number',
        'address_line1',
        'address_line2',
        'city',
        'district',
        'postal_code',
        'payment_terms',
        'notes',
        'status',
    ];

    public function goodsReceivedNotes()
    {
        return $this->hasMany(GoodsReceivedNote::class);
    }

    public static function generateSupplierCode(): string
    {
        $nextNumber = (int) static::withTrashed()->max('id') + 1;
        do {
            $code = 'SUP-' . str_pad((string) $nextNumber++, 6, '0', STR_PAD_LEFT);
        } while (static::withTrashed()->where('supplier_code', $code)->exists());

        return $code;
    }
}
