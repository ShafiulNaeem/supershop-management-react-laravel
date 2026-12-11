<?php

namespace Database\Seeders;

use App\Models\ExpenseCategory;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(PermissionSeeder::class);

        $admin = User::firstOrCreate(
            ['email' => 'admin@supershop.test'],
            ['name' => 'Admin', 'password' => 'password', 'is_active' => true],
        );
        $admin->assignRole(User::SUPER_ROLE);

        $pcs = Unit::firstOrCreate(['short_name' => 'pcs'], ['name' => 'Piece', 'allow_decimal' => false]);
        $kg = Unit::firstOrCreate(['short_name' => 'kg'], ['name' => 'Kilogram', 'allow_decimal' => true]);
        Unit::firstOrCreate(['short_name' => 'gm'], [
            'name' => 'Gram', 'allow_decimal' => true, 'base_unit_id' => $kg->id, 'conversion_factor' => 0.001,
        ]);
        Unit::firstOrCreate(['short_name' => 'ltr'], ['name' => 'Litre', 'allow_decimal' => true]);
        Unit::firstOrCreate(['short_name' => 'box'], [
            'name' => 'Box', 'allow_decimal' => false, 'base_unit_id' => $pcs->id, 'conversion_factor' => 12,
        ]);

        // EXP-01: common shop expenses; more can be added from the Expenses screen.
        foreach (['Rent', 'Electricity bill', 'Salary', 'Transport', 'Internet & phone', 'Repair & maintenance', 'Other'] as $name) {
            ExpenseCategory::firstOrCreate(['name' => $name]);
        }
    }
}
