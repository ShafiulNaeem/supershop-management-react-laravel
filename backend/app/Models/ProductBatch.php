<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductBatch extends Model
{
    protected $guarded = ['id'];

    protected function casts(): array
    {
        return [
            'mfg_date' => 'date',
            'expiry_date' => 'date',
            'unit_cost' => 'decimal:4',
            'quantity_in' => 'decimal:3',
            'quantity_remaining' => 'decimal:3',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    public function purchaseItem(): BelongsTo
    {
        return $this->belongsTo(PurchaseItem::class);
    }

    public function isExpired(): bool
    {
        return $this->expiry_date !== null && $this->expiry_date->lt(today());
    }

    /** Untouched: nothing sold, wasted, returned or adjusted from it yet (PUR-07). */
    public function isUntouched(): bool
    {
        return bccomp((string) $this->quantity_in, (string) $this->quantity_remaining, 3) === 0;
    }
}
