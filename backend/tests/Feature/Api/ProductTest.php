<?php

namespace Tests\Feature\Api;

use App\Models\Product;
use App\Models\Subcategory;

class ProductTest extends ApiTestCase
{
    private ?int $categoryId = null;

    private ?int $unitId = null;

    private function payload(array $overrides = []): array
    {
        $this->categoryId ??= $this->category()->id;
        $this->unitId ??= $this->unit()->id;

        return $overrides + [
            'name' => 'Miniket Rice 5kg',
            'category_id' => $this->categoryId,
            'unit_id' => $this->unitId,
            'cost_price' => 400,
            'sale_price' => 450,
            'description' => 'Premium quality rice',
        ];
    }

    public function test_manager_creates_product_without_subcategory_and_gets_barcode_sku_and_margin(): void
    {
        $this->actingAsRole('Manager');

        $data = $this->postJson('/api/v1/products', $this->payload())
            ->assertCreated()
            ->assertJsonPath('data.subcategory_id', null)
            ->assertJsonPath('data.description', 'Premium quality rice')
            ->assertJsonPath('data.margin_amount', '50.00')
            ->assertJsonPath('data.margin_percent', '11.11')
            ->json('data');

        $this->assertMatchesRegularExpression('/^2\d{12}$/', $data['barcode']);
        $this->assertSame(sprintf('P%06d', $data['id']), $data['sku']);
    }

    public function test_subcategory_must_belong_to_the_category(): void
    {
        $this->actingAsRole('Manager');
        $other = Subcategory::create(['category_id' => $this->category('Drinks')->id, 'name' => 'Juice']);

        $this->postJson('/api/v1/products', $this->payload(['subcategory_id' => $other->id]))
            ->assertStatus(422)
            ->assertJsonValidationErrors('subcategory_id');
    }

    public function test_selling_below_cost_returns_a_warning(): void
    {
        $this->actingAsRole('Manager');

        $this->postJson('/api/v1/products', $this->payload(['sale_price' => 300]))
            ->assertCreated()
            ->assertJsonCount(1, 'warnings');
    }

    public function test_price_change_is_recorded_in_history(): void
    {
        $this->actingAsRole('Manager');
        $id = $this->postJson('/api/v1/products', $this->payload())->json('data.id');

        $this->putJson("/api/v1/products/{$id}", $this->payload(['sale_price' => 470]))->assertOk();

        $this->getJson("/api/v1/products/{$id}")
            ->assertJsonPath('data.price_history.0.old_sale_price', '450.00')
            ->assertJsonPath('data.price_history.0.new_sale_price', '470.00');
    }

    public function test_cashier_cannot_create_and_cannot_see_cost_price(): void
    {
        $product = Product::create($this->payload());
        $this->actingAsRole('Cashier');

        $this->postJson('/api/v1/products', $this->payload())->assertForbidden();

        $row = $this->getJson('/api/v1/products')->assertOk()->json('data.0');
        $this->assertArrayNotHasKey('cost_price', $row);
        $this->assertArrayNotHasKey('margin_percent', $row);

        $this->getJson("/api/v1/products/barcode/{$product->barcode}")->assertOk()->assertJsonPath('data.id', $product->id);
    }

    public function test_search_filter_and_export_use_the_same_query(): void
    {
        $this->actingAsRole('Manager');
        $grocery = $this->category();
        $unit = $this->unit();
        Product::create(['name' => 'Rice', 'category_id' => $grocery->id, 'unit_id' => $unit->id, 'sale_price' => 10]);
        Product::create(['name' => 'Rice Flour', 'category_id' => $grocery->id, 'unit_id' => $unit->id, 'sale_price' => 10, 'is_active' => false]);
        Product::create(['name' => 'Soap', 'category_id' => $grocery->id, 'unit_id' => $unit->id, 'sale_price' => 10]);

        $this->getJson('/api/v1/products?search=rice&is_active=1')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.name', 'Rice');

        // The server stores the file, then the browser downloads it with a signed link.
        $file = $this->getJson('/api/v1/products/export?search=rice&is_active=1&format=csv')
            ->assertCreated()->assertJsonPath('data.rows', 1)->json('data');
        $csv = $this->get($file['download_url'])->assertOk()->streamedContent();
        $this->get(preg_replace('/signature=\w+/', 'signature=bad', $file['download_url']))->assertForbidden();
        $this->getJson('/api/v1/exports')->assertOk()->assertJsonPath('data.0.file_name', $file['file_name']);
        $this->assertStringContainsString('Rice', $csv);
        $this->assertStringNotContainsString('Rice Flour', $csv);
        $this->assertStringNotContainsString('Soap', $csv);
    }

    public function test_product_with_stock_cannot_be_deleted(): void
    {
        $this->actingAsRole('Manager');
        $product = Product::create($this->payload());
        $product->forceFill(['stock_qty' => 5])->save();

        $this->deleteJson("/api/v1/products/{$product->id}")->assertStatus(422);
        $this->assertModelExists($product);
    }

    public function test_stock_status_and_needs_buying_filter(): void
    {
        $this->actingAsRole('Manager');
        $make = function (string $name, int $stock, int $reorder) {
            $p = Product::create($this->payload(['name' => $name, 'reorder_level' => $reorder]));
            $p->forceFill(['stock_qty' => $stock])->save();
        };
        $make('Empty', 0, 0);
        $make('Low', 3, 5);
        $make('Plenty', 50, 5);
        $make('No level set', 2, 0);

        $rows = collect($this->getJson('/api/v1/products?sort=name')->json('data'))->keyBy('name');
        $this->assertTrue($rows['Empty']['is_out_of_stock']);
        $this->assertFalse($rows['Empty']['is_low_stock']);
        $this->assertTrue($rows['Low']['is_low_stock']);
        $this->assertFalse($rows['No level set']['is_low_stock']);

        $names = collect($this->getJson('/api/v1/products?low_stock=1')->json('data'))->pluck('name')->sort()->values()->all();
        $this->assertSame(['Empty', 'Low'], $names);
    }
}
