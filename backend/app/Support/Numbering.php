<?php

namespace App\Support;

use App\Models\NumberSequence;
use Illuminate\Support\Facades\DB;

/** Running numbers such as INV-20261210-0001 (PRN-07). Call inside the saving transaction. */
class Numbering
{
    public static function next(string $prefix): string
    {
        $date = now()->format('Ymd');
        $key = "{$prefix}-{$date}";

        return DB::transaction(function () use ($key) {
            $row = NumberSequence::where('key', $key)->lockForUpdate()->first();
            if (! $row) {
                $row = NumberSequence::create(['key' => $key, 'last_number' => 0]);
                $row = NumberSequence::whereKey($row->id)->lockForUpdate()->first();
            }
            $row->increment('last_number');

            return sprintf('%s-%04d', $key, $row->last_number);
        });
    }
}
