<?php

namespace App\Support;

class Barcode
{
    /**
     * EAN-13 with prefix 2, the range GS1 reserves for in-store codes,
     * so it never clashes with a manufacturer barcode.
     */
    public static function randomInStoreEan13(): string
    {
        $body = '2';
        for ($i = 0; $i < 11; $i++) {
            $body .= (string) random_int(0, 9);
        }

        return $body.self::ean13CheckDigit($body);
    }

    /** @param  string  $first12  the first 12 digits */
    public static function ean13CheckDigit(string $first12): int
    {
        $sum = 0;
        foreach (str_split($first12) as $i => $digit) {
            $sum += (int) $digit * ($i % 2 === 0 ? 1 : 3);
        }

        return (10 - $sum % 10) % 10;
    }
}
