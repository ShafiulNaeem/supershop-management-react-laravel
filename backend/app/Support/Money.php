<?php

namespace App\Support;

/** Exact decimal math for money and quantities (bcmath), rounded half-up. */
class Money
{
    public static function add(string|int|float|null ...$values): string
    {
        $sum = '0';
        foreach ($values as $v) {
            $sum = bcadd($sum, static::s($v), 4);
        }

        return static::r($sum);
    }

    public static function sub(string|int|float|null $a, string|int|float|null $b, int $scale = 2): string
    {
        return static::r(bcsub(static::s($a), static::s($b), 6), $scale);
    }

    public static function mul(string|int|float|null $a, string|int|float|null $b, int $scale = 2): string
    {
        return static::r(bcmul(static::s($a), static::s($b), 8), $scale);
    }

    public static function div(string|int|float|null $a, string|int|float|null $b, int $scale = 2): string
    {
        if (bccomp(static::s($b), '0', 8) === 0) {
            return static::r('0', $scale);
        }

        return static::r(bcdiv(static::s($a), static::s($b), 10), $scale);
    }

    public static function cmp(string|int|float|null $a, string|int|float|null $b, int $scale = 3): int
    {
        return bccomp(static::s($a), static::s($b), $scale);
    }

    public static function min(string $a, string $b): string
    {
        return static::cmp($a, $b, 4) <= 0 ? $a : $b;
    }

    public static function max(string $a, string $b): string
    {
        return static::cmp($a, $b, 4) >= 0 ? $a : $b;
    }

    public static function isZero(string|int|float|null $a, int $scale = 3): bool
    {
        return static::cmp($a, '0', $scale) === 0;
    }

    public static function r(string|int|float|null $value, int $scale = 2): string
    {
        return bcround(static::s($value), $scale, \RoundingMode::HalfAwayFromZero);
    }

    /** Grand total rounding from settings (SET-04): none | nearest_1 | nearest_5 | nearest_10. */
    public static function roundTotal(string $total, string $rule): string
    {
        $step = match ($rule) {
            'nearest_1' => '1', 'nearest_5' => '5', 'nearest_10' => '10', default => null,
        };
        if ($step === null) {
            return static::r($total);
        }

        return static::r(bcmul(bcround(bcdiv($total, $step, 6), 0, \RoundingMode::HalfAwayFromZero), $step, 2));
    }

    /** A quantity for messages: 2.500 → 2.5, 3.000 → 3. */
    public static function qty(string|int|float|null $value): string
    {
        $v = static::r($value, 3);

        return str_contains($v, '.') ? rtrim(rtrim($v, '0'), '.') : $v;
    }

    private static function s(string|int|float|null $v): string
    {
        if ($v === null || $v === '') {
            return '0';
        }
        if (is_float($v)) {
            return number_format($v, 6, '.', '');
        }

        return (string) $v;
    }
}
