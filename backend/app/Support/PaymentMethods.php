<?php

namespace App\Support;

use App\Models\Setting;
use Illuminate\Validation\Rule;

/** PAY-01: payment methods come from settings, so the shop can add its own. */
class PaymentMethods
{
    /** @return list<string> */
    public static function keys(): array
    {
        return array_column(Setting::get('pos', 'payment_methods', []), 'key');
    }

    public static function label(?string $key): string
    {
        foreach (Setting::get('pos', 'payment_methods', []) as $m) {
            if ($m['key'] === $key) {
                return $m['label'];
            }
        }

        return $key === 'due' ? 'Due' : ucfirst((string) $key);
    }

    /** @return list<mixed> validation rule for a method field */
    public static function rule(): array
    {
        return ['required', 'string', Rule::in(static::keys())];
    }
}
