<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Models\Product;
use App\Models\StockAdjustment;
use App\Models\Subcategory;
use App\Models\Unit;
use App\Models\User;
use App\Services\StockService;
use App\Support\Money;
use App\Support\Numbering;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Demo shop catalog: 20 categories, 30 subcategories and 200 products with opening stock.
 *
 *   php artisan db:seed --class=DemoCatalogSeeder
 *
 * Safe to run again: categories and subcategories are matched by name, products by their DEMO-### SKU, and
 * opening stock is only added to a product the run creates. Each demo product without a picture gets its
 * illustration from demo-images/ (a product photo uploaded later is never replaced). Opening stock goes in the same way as the
 * Stock screen's "Opening stock" adjustment, so batches, stock movements and reports agree.
 */
class DemoCatalogSeeder extends Seeder
{
    /** Category => subcategory => [name, unit, sale price, brand, tracks expiry?, VAT %]. */
    private const CATALOG = [
        'Rice & Grains' => [
            'Rice' => [
                ['Miniket Rice 5kg', 'pcs', 420, 'Pran'], ['Nazirshail Rice 5kg', 'pcs', 480, 'ACI'],
                ['Chinigura Aromatic Rice 1kg', 'pcs', 160, 'Pran'], ['Basmati Rice 1kg', 'pcs', 290, 'Fortune'],
                ['Loose Miniket Rice', 'kg', 78, null],
            ],
            'Flour & Atta' => [
                ['Atta (Whole Wheat) 2kg', 'pcs', 130, 'Teer'], ['Maida 1kg', 'pcs', 75, 'Teer'],
                ['Suji 500g', 'pcs', 55, 'Fresh'], ['Rice Flour 500g', 'pcs', 60, 'Radhuni'],
                ['Loose Atta', 'kg', 58, null],
            ],
        ],
        'Pulses & Lentils' => [
            'Dal' => [
                ['Masoor Dal (Deshi) 1kg', 'pcs', 145, 'ACI'], ['Masoor Dal (Bold) 1kg', 'pcs', 115, 'Pran'],
                ['Moong Dal 1kg', 'pcs', 165, 'ACI'], ['Chola (Chickpea) 1kg', 'pcs', 120, 'Pran'],
                ['Khesari Dal', 'kg', 95, null], ['Mashkalai Dal 500g', 'pcs', 90, 'Radhuni'],
                ['Anchor Dal', 'kg', 70, null], ['Loose Masoor Dal', 'kg', 110, null],
                ['Motor Dal 500g', 'pcs', 50, 'Fresh'], ['Mixed Dal 500g', 'pcs', 85, 'Pran'],
            ],
        ],
        'Cooking Oil & Ghee' => [
            'Oil' => [
                ['Soybean Oil 1L', 'pcs', 190, 'Teer'], ['Soybean Oil 5L', 'pcs', 920, 'Rupchanda'],
                ['Mustard Oil 1L', 'pcs', 290, 'Radhuni'], ['Rice Bran Oil 1L', 'pcs', 230, 'Pusti'],
                ['Olive Oil 500ml', 'pcs', 650, 'Borges'], ['Palm Oil', 'ltr', 150, null],
            ],
            'Ghee & Butter' => [
                ['Pure Ghee 200g', 'pcs', 330, 'Aarong Dairy', true], ['Pure Ghee 400g', 'pcs', 640, 'Pran', true],
                ['Salted Butter 200g', 'pcs', 290, 'Aarong Dairy', true], ['Dalda (Vanaspati) 1kg', 'pcs', 260, 'Dalda'],
            ],
        ],
        'Spices & Masala' => [
            'Whole Spices' => [
                ['Cumin Seed (Jeera) 100g', 'pcs', 95, 'Radhuni'], ['Cardamom (Elach) 50g', 'pcs', 260, 'Radhuni'],
                ['Cinnamon (Daruchini) 100g', 'pcs', 70, 'Pran'], ['Bay Leaf 50g', 'pcs', 30, 'Pran'],
                ['Dry Red Chilli', 'kg', 420, null],
            ],
            'Powder & Mixes' => [
                ['Turmeric Powder 200g', 'pcs', 85, 'Radhuni'], ['Chilli Powder 200g', 'pcs', 95, 'Radhuni'],
                ['Coriander Powder 200g', 'pcs', 70, 'Pran'], ['Beef Masala 100g', 'pcs', 80, 'Radhuni'],
                ['Chicken Masala 100g', 'pcs', 75, 'Radhuni'],
            ],
        ],
        'Sugar & Salt' => [
            'Sugar & Salt' => [
                ['White Sugar 1kg', 'pcs', 135, 'Fresh'], ['Loose Sugar', 'kg', 125, null],
                ['Brown Sugar 500g', 'pcs', 110, 'Deshbandhu'], ['Iodized Salt 1kg', 'pcs', 42, 'Molla'],
                ['Pink Salt 500g', 'pcs', 120, 'Pran'], ['Sugar Cubes 250g', 'pcs', 95, 'Fresh'],
                ['Loose Salt', 'kg', 35, null], ['Black Salt 100g', 'pcs', 40, 'Radhuni'],
                ['Gur (Date Molasses) 500g', 'pcs', 220, 'Deshi', true], ['Honey 250g', 'pcs', 350, 'Pran', true],
            ],
        ],
        'Dairy & Eggs' => [
            'Milk & Yogurt' => [
                ['Fresh Milk 500ml', 'pcs', 50, 'Milk Vita', true], ['Fresh Milk 1L', 'pcs', 95, 'Aarong Dairy', true],
                ['Full Cream Milk Powder 500g', 'pcs', 480, 'Dano', true], ['Sweet Yogurt (Doi) 500g', 'pcs', 140, 'Aarong Dairy', true],
                ['Sour Yogurt 500g', 'pcs', 110, 'Pran', true], ['Cheese Slices 200g', 'pcs', 360, 'Amul', true],
            ],
            'Eggs' => [
                ['Farm Eggs (12 pcs)', 'pcs', 155, null, true], ['Deshi Eggs (12 pcs)', 'pcs', 210, null, true],
                ['Duck Eggs (4 pcs)', 'pcs', 90, null, true], ['Loose Farm Egg', 'pcs', 13, null, true],
            ],
        ],
        'Bakery' => [
            'Bread & Cake' => [
                ['Sandwich Bread 400g', 'pcs', 80, 'Bread & Butter', true], ['Milk Bread 300g', 'pcs', 60, 'Fresh', true],
                ['Brown Bread 400g', 'pcs', 95, 'Bread & Butter', true], ['Burger Bun (4 pcs)', 'pcs', 70, 'Fresh', true],
                ['Pound Cake 300g', 'pcs', 150, 'Fresh', true], ['Fruit Cake 350g', 'pcs', 180, 'Olympic', true],
                ['Rusk Toast 300g', 'pcs', 90, 'Olympic', true], ['Dry Cake 250g', 'pcs', 120, 'Bread & Butter', true],
                ['Croissant (2 pcs)', 'pcs', 110, 'Fresh', true], ['Cup Cake (6 pcs)', 'pcs', 130, 'Olympic', true],
            ],
        ],
        'Biscuits & Snacks' => [
            'Biscuits' => [
                ['Energy Plus Biscuit 240g', 'pcs', 50, 'Olympic', false, 5], ['Cream Biscuit 150g', 'pcs', 40, 'Danish', false, 5],
                ['Digestive Biscuit 250g', 'pcs', 120, 'McVitie\'s', false, 5], ['Salted Cracker 200g', 'pcs', 45, 'Pran', false, 5],
                ['Chocolate Cookies 150g', 'pcs', 90, 'Olympic', false, 5],
            ],
            'Chips & Snacks' => [
                ['Potato Crackers 50g', 'pcs', 25, 'Bombay Sweets', false, 5], ['Chanachur 300g', 'pcs', 90, 'Bombay Sweets', false, 5],
                ['Potato Chips 100g', 'pcs', 80, 'Pringles', false, 5], ['Salted Peanuts 200g', 'pcs', 70, 'Pran', false, 5],
                ['Popcorn 80g', 'pcs', 40, 'Pran', false, 5],
            ],
        ],
        'Tea & Coffee' => [
            'Tea' => [
                ['Black Tea 400g', 'pcs', 260, 'Ispahani'], ['Premium Tea 200g', 'pcs', 170, 'Seylon'],
                ['Tea Bags (50 pcs)', 'pcs', 160, 'Tetley'], ['Green Tea Bags (25 pcs)', 'pcs', 220, 'Lipton'],
                ['Loose Tea Leaves', 'kg', 520, null],
            ],
            'Coffee' => [
                ['Instant Coffee 50g', 'pcs', 290, 'Nescafé'], ['Instant Coffee 100g', 'pcs', 540, 'Nescafé'],
                ['Coffee Mix 3-in-1 (10 sachets)', 'pcs', 180, 'Nescafé'], ['Ground Coffee 250g', 'pcs', 750, 'Lavazza'],
                ['Coffee Creamer 200g', 'pcs', 260, 'Coffee Mate'],
            ],
        ],
        'Beverages' => [
            'Soft Drinks' => [
                ['Cola 500ml', 'pcs', 40, 'Coca-Cola', false, 5], ['Cola 2L', 'pcs', 130, 'Coca-Cola', false, 5],
                ['Lemon Soda 500ml', 'pcs', 40, 'Sprite', false, 5], ['Orange Soda 500ml', 'pcs', 40, 'Fanta', false, 5],
                ['Energy Drink 250ml', 'pcs', 45, 'Speed', false, 5],
            ],
            'Juice & Water' => [
                ['Mango Juice 1L', 'pcs', 130, 'Pran', true, 5], ['Orange Juice 1L', 'pcs', 220, 'Shezan', true, 5],
                ['Mineral Water 500ml', 'pcs', 20, 'Mum'], ['Mineral Water 1.5L', 'pcs', 35, 'Mum'],
                ['Mineral Water 5L', 'pcs', 90, 'Kinley'],
            ],
        ],
        'Noodles & Pasta' => [
            'Noodles & Pasta' => [
                ['Instant Noodles (Masala) 8-pack', 'pcs', 160, 'Mama'], ['Instant Noodles (Chicken) 4-pack', 'pcs', 85, 'Maggi'],
                ['Cup Noodles 60g', 'pcs', 45, 'Mr. Noodles'], ['Spaghetti 500g', 'pcs', 150, 'Pran'],
                ['Macaroni 500g', 'pcs', 110, 'Pran'], ['Vermicelli (Semai) 200g', 'pcs', 45, 'Banoful'],
                ['Lachcha Semai 200g', 'pcs', 70, 'Banoful'], ['Hakka Noodles 300g', 'pcs', 95, 'Ching\'s'],
                ['Penne Pasta 500g', 'pcs', 180, 'Barilla'], ['Soup Mix (Chicken) 50g', 'pcs', 60, 'Knorr'],
            ],
        ],
        'Breakfast & Spreads' => [
            'Cereal & Spreads' => [
                ['Corn Flakes 275g', 'pcs', 320, 'Kellogg\'s'], ['Oats 500g', 'pcs', 290, 'Quaker'],
                ['Muesli 500g', 'pcs', 650, 'Kellogg\'s'], ['Mixed Fruit Jam 500g', 'pcs', 260, 'Pran'],
                ['Orange Marmalade 340g', 'pcs', 320, 'Ahmed'], ['Peanut Butter 340g', 'pcs', 450, 'Skippy'],
                ['Chocolate Spread 350g', 'pcs', 520, 'Nutella'], ['Mango Pickle 400g', 'pcs', 180, 'Ahmed'],
                ['Tomato Ketchup 340g', 'pcs', 160, 'Pran'], ['Mayonnaise 250g', 'pcs', 220, 'Kewpie'],
            ],
        ],
        'Fruits' => [
            'Fresh Fruits' => [
                ['Banana (Sagor) (dozen)', 'pcs', 120, null], ['Apple (Fuji)', 'kg', 320, null],
                ['Orange (Malta)', 'kg', 280, null], ['Mango (Himsagar)', 'kg', 160, null],
                ['Grapes (Green)', 'kg', 420, null], ['Pomegranate', 'kg', 480, null],
                ['Papaya', 'kg', 90, null], ['Guava', 'kg', 100, null],
                ['Pineapple', 'pcs', 70, null], ['Watermelon', 'kg', 60, null],
            ],
        ],
        'Vegetables' => [
            'Fresh Vegetables' => [
                ['Potato (Deshi)', 'kg', 45, null], ['Onion (Deshi)', 'kg', 90, null],
                ['Garlic (Deshi)', 'kg', 220, null], ['Ginger', 'kg', 240, null],
                ['Tomato', 'kg', 80, null], ['Green Chilli', 'kg', 160, null],
                ['Cucumber', 'kg', 60, null], ['Carrot', 'kg', 70, null],
                ['Cauliflower', 'pcs', 50, null], ['Brinjal (Begun)', 'kg', 70, null],
            ],
        ],
        'Meat & Fish' => [
            'Chicken & Meat' => [
                ['Broiler Chicken (dressed)', 'kg', 290, null, true], ['Chicken Breast Boneless', 'kg', 480, null, true],
                ['Beef (bone-in)', 'kg', 780, null, true], ['Mutton', 'kg', 1150, null, true],
                ['Chicken Drumstick', 'kg', 420, null, true],
            ],
            'Fish' => [
                ['Rui Fish', 'kg', 380, null, true], ['Hilsa (Ilish) 1kg size', 'kg', 1600, null, true],
                ['Pangas Fish', 'kg', 200, null, true], ['Tilapia Fish', 'kg', 240, null, true],
                ['Golda Chingri (Prawn)', 'kg', 950, null, true],
            ],
        ],
        'Frozen Food' => [
            'Frozen Snacks' => [
                ['Chicken Nuggets 250g', 'pcs', 280, 'Kazi Farms', true], ['Chicken Sausage 340g', 'pcs', 320, 'Golden Harvest', true],
                ['French Fries 500g', 'pcs', 240, 'Golden Harvest', true], ['Vegetable Samosa (12 pcs)', 'pcs', 180, 'Golden Harvest', true],
                ['Chicken Spring Roll (12 pcs)', 'pcs', 260, 'Kazi Farms', true], ['Paratha (20 pcs)', 'pcs', 220, 'Golden Harvest', true],
                ['Mixed Vegetables 500g', 'pcs', 160, 'Golden Harvest', true], ['Green Peas 500g', 'pcs', 150, 'Golden Harvest', true],
                ['Vanilla Ice Cream 1L', 'pcs', 330, 'Igloo', true], ['Chicken Meatballs 300g', 'pcs', 290, 'Kazi Farms', true],
            ],
        ],
        'Baby Care' => [
            'Baby Food & Care' => [
                ['Infant Formula Stage 1 350g', 'pcs', 950, 'Lactogen', true], ['Infant Formula Stage 2 350g', 'pcs', 920, 'Lactogen', true],
                ['Baby Cereal (Rice) 300g', 'pcs', 520, 'Cerelac', true], ['Baby Diapers M (40 pcs)', 'pcs', 1250, 'Huggies'],
                ['Baby Diapers L (36 pcs)', 'pcs', 1290, 'Huggies'], ['Baby Wipes (80 pcs)', 'pcs', 280, 'Johnson\'s'],
                ['Baby Lotion 200ml', 'pcs', 420, 'Johnson\'s', false, 5], ['Baby Shampoo 200ml', 'pcs', 390, 'Johnson\'s', false, 5],
                ['Baby Soap 75g', 'pcs', 110, 'Johnson\'s', false, 5], ['Baby Powder 200g', 'pcs', 260, 'Johnson\'s', false, 5],
            ],
        ],
        'Personal Care' => [
            'Soap & Body Wash' => [
                ['Beauty Soap 100g', 'pcs', 60, 'Lux', false, 5], ['Antibacterial Soap 100g', 'pcs', 65, 'Lifebuoy', false, 5],
                ['Body Wash 250ml', 'pcs', 380, 'Dove', false, 5], ['Hand Wash Refill 170ml', 'pcs', 85, 'Lifebuoy', false, 5],
                ['Toothpaste 200g', 'pcs', 160, 'Pepsodent', false, 5],
            ],
            'Hair Care' => [
                ['Shampoo 340ml', 'pcs', 520, 'Sunsilk', false, 5], ['Anti-dandruff Shampoo 180ml', 'pcs', 360, 'Clear', false, 5],
                ['Coconut Hair Oil 200ml', 'pcs', 180, 'Parachute', false, 5], ['Hair Conditioner 180ml', 'pcs', 330, 'Dove', false, 5],
                ['Hair Gel 100g', 'pcs', 220, 'Set Wet', false, 5],
            ],
        ],
        'Household & Cleaning' => [
            'Laundry' => [
                ['Washing Powder 1kg', 'pcs', 170, 'Wheel', false, 5], ['Detergent Powder 500g', 'pcs', 130, 'Surf Excel', false, 5],
                ['Liquid Detergent 1L', 'pcs', 420, 'Ariel', false, 5], ['Laundry Soap 130g', 'pcs', 35, 'Wheel', false, 5],
                ['Fabric Softener 400ml', 'pcs', 290, 'Comfort', false, 5],
            ],
            'Cleaners' => [
                ['Dishwashing Liquid 500ml', 'pcs', 140, 'Vim', false, 5], ['Dishwashing Bar 300g', 'pcs', 45, 'Vim', false, 5],
                ['Toilet Cleaner 500ml', 'pcs', 160, 'Harpic', false, 5], ['Floor Cleaner 500ml', 'pcs', 180, 'Lizol', false, 5],
                ['Glass Cleaner 500ml', 'pcs', 210, 'Colin', false, 5],
            ],
        ],
        'Stationery' => [
            'Stationery' => [
                ['Ball Pen (Blue)', 'pcs', 10, 'Matador'], ['Gel Pen (Black)', 'pcs', 20, 'Econo'],
                ['Pencil (HB) 12 pcs', 'pcs', 80, 'Staedtler'], ['Exercise Book 120 pages', 'pcs', 50, 'Fresh'],
                ['A4 Paper (500 sheets)', 'pcs', 520, 'Double A'], ['Eraser', 'pcs', 10, 'Apsara'],
                ['Sharpener', 'pcs', 10, 'Apsara'], ['Glue Stick 15g', 'pcs', 40, 'UHU'],
                ['Stapler with Pins', 'pcs', 180, 'Kangaro'], ['Marker Pen (Permanent)', 'pcs', 35, 'Artline'],
            ],
        ],
    ];

    public function run(StockService $stock): void
    {
        mt_srand(2026); // same demo stock on every fresh database

        $units = [
            'pcs' => Unit::firstOrCreate(['short_name' => 'pcs'], ['name' => 'Piece', 'allow_decimal' => false]),
            'kg' => Unit::firstOrCreate(['short_name' => 'kg'], ['name' => 'Kilogram', 'allow_decimal' => true]),
            'ltr' => Unit::firstOrCreate(['short_name' => 'ltr'], ['name' => 'Litre', 'allow_decimal' => true]),
        ];
        $adminId = User::role(User::SUPER_ROLE)->value('id');
        $n = 0;
        $created = 0;

        DB::transaction(function () use ($stock, $units, $adminId, &$n, &$created) {
            foreach (self::CATALOG as $categoryName => $subcategories) {
                $category = Category::firstOrCreate(['name' => $categoryName]);
                foreach ($subcategories as $subName => $items) {
                    $sub = Subcategory::firstOrCreate(['category_id' => $category->id, 'name' => $subName]);
                    foreach ($items as $item) {
                        $n++;
                        [$name, $unit, $price] = $item;
                        $sku = sprintf('DEMO-%03d', $n);
                        if (Product::where('sku', $sku)->exists()) {
                            continue;
                        }
                        $trackExpiry = $item[4] ?? false;
                        $cost = round($price * mt_rand(78, 90) / 100, 2);
                        $loose = $unit !== 'pcs';
                        $product = Product::create([
                            'name' => $name, 'sku' => $sku, 'category_id' => $category->id, 'subcategory_id' => $sub->id,
                            'brand' => $item[3] ?? null, 'unit_id' => $units[$unit]->id,
                            'cost_price' => $cost, 'sale_price' => $price, 'vat_percent' => $item[5] ?? 0,
                            'reorder_level' => $loose ? 5 : 10, 'track_expiry' => $trackExpiry,
                        ]);
                        $created++;

                        // Most items stocked, some running low, every 25th sold out.
                        if ($n % 25 === 0) {
                            continue;
                        }
                        $qty = $n % 9 === 0 ? mt_rand(2, 8) : ($loose ? mt_rand(10, 80) + (mt_rand(0, 1) ? 0.5 : 0) : mt_rand(12, 120));
                        $this->openingStock($stock, $product, Money::r($qty, 3), (string) $cost, $trackExpiry, $adminId);
                    }
                }
            }
        });

        $pictured = $this->attachImages();
        $this->command?->info("Demo catalog: {$created} new products (of {$n}), ".count(self::CATALOG)." categories, {$pictured} pictures added.");
    }

    /** Copies demo-images/DEMO-###.jpg onto the matching product when it has no picture yet. */
    private function attachImages(): int
    {
        $dir = __DIR__.'/demo-images';
        $count = 0;
        Product::where('sku', 'like', 'DEMO-%')->whereNull('image')->each(function (Product $product) use ($dir, &$count) {
            $file = "{$dir}/{$product->sku}.jpg";
            if (! is_file($file)) {
                return;
            }
            $path = 'products/demo/'.strtolower($product->sku).'.jpg';
            Storage::disk('public')->put($path, file_get_contents($file));
            $product->forceFill(['image' => $path])->saveQuietly();
            $count++;
        });

        return $count;
    }

    private function openingStock(StockService $stock, Product $product, string $qty, string $cost, bool $trackExpiry, ?int $adminId): void
    {
        $adjustment = StockAdjustment::create([
            'reference_no' => Numbering::next('ADJ'),
            'product_id' => $product->id,
            'adjustment_date' => today()->toDateString(),
            'quantity' => $qty,
            'unit_cost' => $cost,
            'reason' => 'opening',
            'note' => 'Demo opening stock',
            'created_by' => $adminId,
        ]);
        $batch = $stock->receive($product, $qty, $cost, 'adjustment', $adjustment, $adjustment->reference_no, [
            'batch_no' => $trackExpiry ? 'OPEN-'.$product->id : null,
            'expiry_date' => $trackExpiry ? today()->addDays(mt_rand(7, 180))->toDateString() : null,
        ], 'Demo opening stock', 'opening');
        $adjustment->update(['batch_id' => $batch->id]);
    }
}
