<?php

namespace Tests\Feature\Api;

use App\Models\Category;
use App\Models\Product;
use App\Models\Subcategory;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Spatie\Permission\Models\Role;

class CatalogAndSettingsTest extends ApiTestCase
{
    public function test_branding_is_public_and_gives_only_the_company_name_and_logo(): void
    {
        $this->getJson('/api/v1/branding')->assertOk()->assertExactJson(['data' => ['name' => 'My Super Shop', 'logo' => null]]);
        \App\Models\Setting::putGroup('company', ['name' => '  ']);
        $this->getJson('/api/v1/branding')->assertOk()->assertJsonPath('data.name', null);
        $this->getJson('/api/v1/settings')->assertUnauthorized();
    }

    public function test_category_in_use_cannot_be_deleted_but_empty_one_can(): void
    {
        $this->actingAsRole('Manager');
        $used = $this->category('Grocery');
        Subcategory::create(['category_id' => $used->id, 'name' => 'Rice']);
        $empty = $this->category('Toys');

        $this->deleteJson("/api/v1/categories/{$used->id}")->assertStatus(422);
        $this->deleteJson("/api/v1/categories/{$empty->id}")->assertOk();
    }

    public function test_categories_sort_by_product_count(): void
    {
        $this->actingAsRole('Manager');
        $unit = $this->unit();
        $this->category('Empty');
        $busy = $this->category('Busy');
        Product::create(['name' => 'A', 'category_id' => $busy->id, 'unit_id' => $unit->id, 'sale_price' => 1]);

        $this->getJson('/api/v1/categories?sort=-products_count')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Busy');
    }

    public function test_unit_cannot_use_itself_as_base(): void
    {
        $this->actingAsRole('Manager');
        $unit = $this->unit();

        $this->putJson("/api/v1/units/{$unit->id}", [
            'name' => 'Piece', 'short_name' => 'pcs', 'base_unit_id' => $unit->id, 'conversion_factor' => 2,
        ])->assertStatus(422)->assertJsonValidationErrors('base_unit_id');
    }

    public function test_admin_updates_currency_and_decimal_settings(): void
    {
        $this->actingAsRole('Admin');

        $this->putJson('/api/v1/settings/currency', [
            'name' => 'US Dollar', 'code' => 'USD', 'symbol' => '$', 'position' => 'before', 'thousand_separator' => ',',
        ])->assertOk()->assertJsonPath('data.currency.code', 'USD');

        $this->putJson('/api/v1/settings/decimal', ['price_decimals' => 5, 'qty_decimals' => 2, 'rounding' => 'none'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('price_decimals');

        $this->getJson('/api/v1/settings')->assertJsonPath('data.currency.symbol', '$');
    }

    public function test_manager_cannot_change_settings(): void
    {
        $this->actingAsRole('Manager');

        $this->putJson('/api/v1/settings/company', ['name' => 'X'])->assertForbidden();
    }

    public function test_non_admin_with_user_rights_cannot_grant_admin_role(): void
    {
        $actor = $this->actingAsRole('Manager');
        $actor->givePermissionTo(['users.create', 'users.edit']);

        $this->postJson('/api/v1/users', [
            'name' => 'Sneaky', 'email' => 'sneaky@example.com', 'password' => 'password123', 'role' => User::SUPER_ROLE,
        ])->assertForbidden();
    }

    public function test_role_permissions_are_saved_and_admin_role_is_locked(): void
    {
        $this->actingAsRole('Admin');

        $id = $this->postJson('/api/v1/roles', ['name' => 'Store keeper', 'permissions' => ['products.view', 'stock.view']])
            ->assertCreated()
            ->json('data.id');
        $this->getJson('/api/v1/roles')->assertJsonFragment(['name' => 'Store keeper', 'permissions' => ['products.view', 'stock.view']]);

        $adminRoleId = Role::findByName(User::SUPER_ROLE, 'web')->id;
        $this->deleteJson("/api/v1/roles/{$adminRoleId}")->assertStatus(422);
        $this->deleteJson("/api/v1/roles/{$id}")->assertOk();
    }

    public function test_admin_creates_staff_with_role_and_turning_off_logs_them_out(): void
    {
        $this->actingAsRole('Admin');

        $id = $this->postJson('/api/v1/users', [
            'name' => 'Rahim', 'email' => 'rahim@example.com', 'phone' => '01811111111', 'password' => 'password123', 'role' => 'Cashier',
        ])->assertCreated()->assertJsonPath('data.role', 'Cashier')->json('data.id');

        $staff = User::find($id);
        $this->assertTrue($staff->hasRole('Cashier'));
        $staff->createToken('web');

        $this->putJson("/api/v1/users/{$id}", [
            'name' => 'Rahim', 'email' => 'rahim@example.com', 'role' => 'Manager', 'is_active' => false,
        ])->assertOk()->assertJsonPath('data.role', 'Manager');

        $this->assertSame(0, $staff->tokens()->count());
    }

    public function test_category_picture_can_be_added_replaced_and_removed(): void
    {
        Storage::fake('public');
        $this->actingAsRole('Admin');

        $id = $this->post('/api/v1/categories', ['name' => 'Drinks', 'image' => UploadedFile::fake()->image('a.jpg')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
        $first = Category::find($id)->image;
        Storage::disk('public')->assertExists($first);
        $this->getJson("/api/v1/categories/{$id}")->assertJsonPath('image_url', Storage::disk('public')->url($first));

        $this->post("/api/v1/categories/{$id}", ['name' => 'Drinks', 'image' => UploadedFile::fake()->image('b.png')], ['Accept' => 'application/json'])->assertOk();
        Storage::disk('public')->assertMissing($first);

        $this->post("/api/v1/categories/{$id}", ['name' => 'Drinks', 'remove_image' => '1'], ['Accept' => 'application/json'])->assertOk();
        $this->assertNull(Category::find($id)->image);
    }
}
