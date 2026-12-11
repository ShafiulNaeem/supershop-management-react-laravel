<?php

namespace Tests\Feature\Api;

use App\Models\Category;
use App\Models\Unit;
use App\Models\User;
use Database\Seeders\PermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

abstract class ApiTestCase extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(PermissionSeeder::class);
        Storage::fake('local'); // exports are written here
    }

    protected function actingAsRole(string $role): User
    {
        $user = User::factory()->create();
        $user->assignRole($role);
        Sanctum::actingAs($user);

        return $user;
    }

    protected function unit(array $attrs = []): Unit
    {
        return Unit::create($attrs + ['name' => 'Piece', 'short_name' => 'pcs']);
    }

    protected function category(string $name = 'Grocery'): Category
    {
        return Category::create(['name' => $name]);
    }
}
