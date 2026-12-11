<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Unit extends Model
{
    protected $fillable = ['name', 'short_name', 'allow_decimal', 'base_unit_id', 'conversion_factor', 'is_active'];

    protected function casts(): array
    {
        return [
            'allow_decimal' => 'boolean',
            'conversion_factor' => 'decimal:4',
            'is_active' => 'boolean',
        ];
    }

    public function baseUnit(): BelongsTo
    {
        return $this->belongsTo(Unit::class, 'base_unit_id');
    }

    public function products(): HasMany
    {
        return $this->hasMany(Product::class);
    }

    /** Units that other records point to are deactivated, never deleted (UNT-03). */
    public function isInUse(): bool
    {
        return $this->products()->exists() || Unit::where('base_unit_id', $this->id)->exists();
    }
}
