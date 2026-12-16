<?php

namespace Database\Seeders;

use App\Models\MenuItem;
use App\Models\MenuItemImage;
use Illuminate\Database\Seeder;

class MenuItemImageSeeder extends Seeder
{
    private const IMAGE_URLS = [
        'SKU-CHICKEN-KOTTU' => 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85',
        'SKU-CHEESE-KOTTU' => 'https://images.unsplash.com/photo-1555126634-323283e090fa?auto=format&fit=crop&w=900&q=85',
        'SKU-SEAFOOD-KOTTU' => 'https://images.unsplash.com/photo-1565680018434-b513d5e5fd47?auto=format&fit=crop&w=900&q=85',
        'SKU-CHICKEN-FRIED-RICE' => 'https://images.unsplash.com/photo-1603133872878-684f208fb84b?auto=format&fit=crop&w=900&q=85',
        'SKU-SEAFOOD-FRIED-RICE' => 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=900&q=85',
        'SKU-EGG-FRIED-RICE' => 'https://images.unsplash.com/photo-1512058564366-18510be2db19?auto=format&fit=crop&w=900&q=85',
        'SKU-CHICKEN-NOODLES' => 'https://images.unsplash.com/photo-1569718212165-3a8278d5f624?auto=format&fit=crop&w=900&q=85',
        'SKU-VEGETABLE-NOODLES' => 'https://images.unsplash.com/photo-1555126634-323283e090fa?auto=format&fit=crop&w=900&q=85',
        'SKU-FISH-BUN' => 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=900&q=85',
        'SKU-CHICKEN-BUN' => 'https://images.unsplash.com/photo-1606755962773-d324e0a13086?auto=format&fit=crop&w=900&q=85',
        'SKU-EGG-BUN' => 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=900&q=85',
        'SKU-CHOC-MILKSHAKE' => 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=900&q=85',
        'SKU-STRAWBERRY-MILKSHAKE' => 'https://images.unsplash.com/photo-1553787499-6f9133860278?auto=format&fit=crop&w=900&q=85',
        'SKU-VANILLA-MILKSHAKE' => 'https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=900&q=85',
        'SKU-VEGETABLE-ROLL' => 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=900&q=85',
        'SKU-CHICKEN-RICE-CURRY' => 'https://images.unsplash.com/photo-1603894584373-5ac82b2ae398?auto=format&fit=crop&w=900&q=85',
        'SKU-WATTALAPPAM' => 'https://images.unsplash.com/photo-1488477181946-6428a0291777?auto=format&fit=crop&w=900&q=85',
    ];

    public function run(): void
    {
        foreach (MenuItem::query()->whereIn('sku', array_keys(self::IMAGE_URLS))->get() as $item) {
            // Remove only the placeholder records previously made by this seeder.
            MenuItemImage::where('menu_item_id', $item->id)
                ->where('image_path', 'like', 'menu-items/seed/%')
                ->delete();

            MenuItemImage::where('menu_item_id', $item->id)
                ->where('is_primary', true)
                ->update(['is_primary' => false]);

            MenuItemImage::updateOrCreate(
                ['menu_item_id' => $item->id, 'display_order' => 1],
                [
                    'image_path' => self::IMAGE_URLS[$item->sku],
                    'alt_text' => $item->name,
                    'is_primary' => true,
                ],
            );
        }
    }
}
