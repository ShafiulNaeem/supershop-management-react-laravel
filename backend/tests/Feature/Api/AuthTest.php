<?php

namespace Tests\Feature\Api;

use App\Models\User;

class AuthTest extends ApiTestCase
{
    public function test_user_logs_in_with_email_or_phone(): void
    {
        $user = User::factory()->create(['phone' => '01700000000', 'password' => 'secret123']);
        $user->assignRole('Cashier');

        $this->postJson('/api/v1/auth/login', ['login' => $user->email, 'password' => 'secret123'])
            ->assertOk()
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'roles'], 'permissions', 'settings' => ['currency', 'decimal']])
            ->assertJsonFragment(['permissions' => ['customers.collect_due', 'customers.create', 'customers.view', 'pos.access', 'products.view', 'sales.view']]);

        $this->postJson('/api/v1/auth/login', ['login' => '01700000000', 'password' => 'secret123'])->assertOk();
    }

    public function test_wrong_password_is_rejected(): void
    {
        $user = User::factory()->create(['password' => 'secret123']);

        $this->postJson('/api/v1/auth/login', ['login' => $user->email, 'password' => 'nope'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('login');
    }

    public function test_inactive_user_cannot_log_in_or_use_an_old_token(): void
    {
        $user = User::factory()->create(['password' => 'secret123']);
        $user->assignRole('Admin');
        $token = $user->createToken('web')->plainTextToken;
        $user->update(['is_active' => false]);

        $this->postJson('/api/v1/auth/login', ['login' => $user->email, 'password' => 'secret123'])
            ->assertStatus(422);
        $this->withToken($token)->getJson('/api/v1/auth/me')->assertStatus(401);
    }

    public function test_admin_receives_every_permission(): void
    {
        $this->actingAsRole('Admin');

        $permissions = $this->getJson('/api/v1/auth/me')->assertOk()->json('permissions');

        $this->assertContains('settings.update', $permissions);
        $this->assertContains('reports.view_profit', $permissions);
    }

    public function test_guest_is_rejected(): void
    {
        $this->getJson('/api/v1/products')->assertStatus(401);
    }
}
