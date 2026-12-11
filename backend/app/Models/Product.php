<?php

namespace App\Models;

use App\Support\Barcode;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Product extends Model
{
    protected $fillable = [
        'name', 'sku', 'barcode', 'category_id', 'subcategory_id', 'brand', 'description', 'unit_id',
        'cost_price', 'sale_price', 'vat_percent', 'reorder_level', 'track_expiry', 'image', 'is_active',
    ];

    protected function casts(): array
    {
        return [
            'cost_price' => 'decimal:2',
            'sale_price' => 'decimal:2',
            'vat_percent' => 'decimal:2',
            'reorder_level' => 'decimal:3',
            'stock_qty' => 'decimal:3',
            'track_expiry' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // PRD-03: a product without a barcode gets an in-store EAN-13 code.
        static::creating(function (Product $product) {
            if (blank($product->barcode)) {
                do {
                    $code = Barcode::randomInStoreEan13();
                } while (static::where('barcode', $code)->exists());
                $product->barcode = $code;
            }
            if (blank($product->sku)) {
                $product->sku = 'TMP-'.uniqid();
            }
        });

        // SKU defaults to P000123 once the id is known.
        static::created(function (Product $product) {
            if (str_starts_with($product->sku, 'TMP-')) {
                $product->sku = sprintf('P%06d', $product->id);
                $product->saveQuietly();
            }
        });
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function subcategory(): BelongsTo
    {
        return $this->belongsTo(Subcategory::class);
    }

    public function unit(): BelongsTo
    {
        return $this->belongsTo(Unit::class);
    }

    public function priceHistories(): HasMany
    {
        return $this->hasMany(ProductPriceHistory::class)->latest('created_at');
    }

    /** Sale price minus cost price (PRD-04). */
    public function marginAmount(): string
    {
        return bcsub((string) $this->sale_price, (string) $this->cost_price, 2);
    }

    /** Margin as a percent of the sale price; null when the sale price is zero. */
    public function marginPercent(): ?string
    {
        if (bccomp((string) $this->sale_price, '0', 2) === 0) {
            return null;
        }

        return bcdiv(bcmul($this->marginAmount(), '100', 4), (string) $this->sale_price, 2);
    }

    public function isOutOfStock(): bool
    {
        return bccomp((string) $this->stock_qty, '0', 3) <= 0;
    }

    /** Low only counts when a reorder level was set; zero stock is reported as "out" instead. */
    public function isLowStock(): bool
    {
        return ! $this->isOutOfStock()
            && bccomp((string) $this->reorder_level, '0', 3) > 0
            && bccomp((string) $this->stock_qty, (string) $this->reorder_level, 3) <= 0;
    }

    public function barcodes(): HasMany
    {
        return $this->hasMany(ProductBarcode::class);
    }

    public function batches(): HasMany
    {
        return $this->hasMany(ProductBatch::class);
    }

    public function movements(): HasMany
    {
        return $this->hasMany(StockMovement::class);
    }

    /**
     * Find an active product by its main barcode or an extra one (PRD-08).
     *
     * @return array{0: Product, 1: string}|null the product and how many units the scanned code stands for
     */
    public static function findByAnyBarcode(string $code): ?array
    {
        $product = static::where('barcode', $code)->where('is_active', true)->first();
        if ($product) {
            return [$product, '1'];
        }
        $extra = ProductBarcode::where('barcode', $code)->first();
        if ($extra && $extra->product?->is_active) {
            return [$extra->product, (string) $extra->quantity];
        }

        return null;
    }

    /** A product with stock or any history is turned off instead of deleted. */
    public function isInUse(): bool
    {
        return bccomp((string) $this->stock_qty, '0', 3) !== 0
            || $this->movements()->exists()
            || PurchaseItem::where('product_id', $this->id)->exists()
            || SaleItem::where('product_id', $this->id)->exists();
    }
}
