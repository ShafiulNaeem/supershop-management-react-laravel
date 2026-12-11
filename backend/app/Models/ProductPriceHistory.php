<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductPriceHistory extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = [
        'product_id', 'old_cost_price', 'new_cost_price', 'old_sale_price', 'new_sale_price', 'source', 'changed_by',
    ];

    protected function casts(): array
    {
        return [
            'old_cost_price' => 'decimal:2',
            'new_cost_price' => 'decimal:2',
            'old_sale_price' => 'decimal:2',
            'new_sale_price' => 'decimal:2',
        ];
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
