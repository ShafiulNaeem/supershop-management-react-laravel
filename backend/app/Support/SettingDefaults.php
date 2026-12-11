<?php

namespace App\Support;

use Illuminate\Validation\Rule;

/**
 * Setting groups (SRS SET-01..06): default values and validation rules.
 * A key that is not listed here cannot be saved.
 */
class SettingDefaults
{
    /** @return array<string, array<string, mixed>> */
    public static function all(): array
    {
        return [
            'company' => [
                'name' => 'My Super Shop',
                'logo' => null,
                'address' => '',
                'phone' => '',
                'email' => '',
                'vat_number' => '',
                'trade_license' => '',
            ],
            'currency' => [
                'name' => 'Bangladeshi Taka',
                'code' => 'BDT',
                'symbol' => '৳',
                'position' => 'before', // before | after
                'thousand_separator' => ',',
            ],
            'datetime' => [
                'timezone' => 'Asia/Dhaka',
                'date_format' => 'DD/MM/YYYY',
                'time_format' => '12', // 12 | 24
            ],
            'decimal' => [
                'price_decimals' => 2,
                'qty_decimals' => 2,
                'rounding' => 'none', // none | nearest_1 | nearest_5 | nearest_10
            ],
            'invoice' => [
                'prefix' => 'INV',
                'footer' => 'Thank you for shopping with us!',
                'paper_size' => '80mm', // 58mm | 80mm | A4
                'print_logo' => true,
            ],
            'stock' => [
                'default_vat_percent' => 0,
                'allow_negative_stock' => false,
                'costing_method' => 'weighted_average', // weighted_average | last_purchase
                'near_expiry_days' => 30,
            ],
            'pos' => [
                'max_discount_percent' => 10,   // POS-05: cashier limit without sales.discount_over_limit
                'allow_due_sale' => true,       // PAY-05
                'require_shift' => false,       // POS-12: must open a shift before selling
                'auto_print' => true,           // PRN-01
                'payment_methods' => [          // PAY-01
                    ['key' => 'cash', 'label' => 'Cash', 'needs_reference' => false],
                    ['key' => 'card', 'label' => 'Card', 'needs_reference' => true],
                    ['key' => 'bkash', 'label' => 'bKash', 'needs_reference' => true],
                    ['key' => 'nagad', 'label' => 'Nagad', 'needs_reference' => true],
                    ['key' => 'rocket', 'label' => 'Rocket', 'needs_reference' => true],
                ],
            ],
            'backup' => [
                'daily' => true,                // SET-07
                'time' => '23:30',
                'keep' => 14,
            ],
        ];
    }

    /** @return array<string, mixed> */
    public static function rules(string $group): array
    {
        return match ($group) {
            'company' => [
                'name' => ['required', 'string', 'max:150'],
                'logo' => ['nullable', 'string', 'max:255'],
                'address' => ['nullable', 'string', 'max:500'],
                'phone' => ['nullable', 'string', 'max:50'],
                'email' => ['nullable', 'email', 'max:150'],
                'vat_number' => ['nullable', 'string', 'max:50'],
                'trade_license' => ['nullable', 'string', 'max:50'],
            ],
            'currency' => [
                'name' => ['required', 'string', 'max:50'],
                'code' => ['required', 'string', 'size:3'],
                'symbol' => ['required', 'string', 'max:5'],
                'position' => ['required', Rule::in(['before', 'after'])],
                'thousand_separator' => ['present', Rule::in([',', '.', ' ', ''])],
            ],
            'datetime' => [
                'timezone' => ['required', 'timezone'],
                'date_format' => ['required', Rule::in(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD', 'DD-MM-YYYY', 'DD MMM YYYY'])],
                'time_format' => ['required', Rule::in(['12', '24'])],
            ],
            'decimal' => [
                'price_decimals' => ['required', 'integer', 'between:0,3'],
                'qty_decimals' => ['required', 'integer', 'between:0,3'],
                'rounding' => ['required', Rule::in(['none', 'nearest_1', 'nearest_5', 'nearest_10'])],
            ],
            'invoice' => [
                'prefix' => ['required', 'string', 'max:10', 'alpha_dash'],
                'footer' => ['nullable', 'string', 'max:300'],
                'paper_size' => ['required', Rule::in(['58mm', '80mm', 'A4'])],
                'print_logo' => ['required', 'boolean'],
            ],
            'stock' => [
                'default_vat_percent' => ['required', 'numeric', 'between:0,100'],
                'allow_negative_stock' => ['required', 'boolean'],
                'costing_method' => ['required', Rule::in(['weighted_average', 'last_purchase'])],
                'near_expiry_days' => ['required', 'integer', 'between:1,365'],
            ],
            'pos' => [
                'max_discount_percent' => ['required', 'numeric', 'between:0,100'],
                'allow_due_sale' => ['required', 'boolean'],
                'require_shift' => ['required', 'boolean'],
                'auto_print' => ['required', 'boolean'],
                'payment_methods' => ['required', 'array', 'min:1', 'max:15'],
                'payment_methods.*.key' => ['required', 'string', 'max:30', 'alpha_dash', 'distinct'],
                'payment_methods.*.label' => ['required', 'string', 'max:40'],
                'payment_methods.*.needs_reference' => ['required', 'boolean'],
            ],
            'backup' => [
                'daily' => ['required', 'boolean'],
                'time' => ['required', 'date_format:H:i'],
                'keep' => ['required', 'integer', 'between:1,365'],
            ],
            default => [],
        };
    }

    public static function hasGroup(string $group): bool
    {
        return array_key_exists($group, self::all());
    }
}
