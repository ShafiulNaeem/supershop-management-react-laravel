<?php

namespace App\Http\Resources;

use App\Models\Product;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\Storage;

/** @mixin Product */
class ProductResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $canSeeCost = (bool) $request->user()?->can('products.view_cost');

        return [
            'id' => $this->id,
            'name' => $this->name,
            'sku' => $this->sku,
            'barcode' => $this->barcode,
            'brand' => $this->brand,
            'description' => $this->description,
            'category' => $this->whenLoaded('category', fn () => $this->category?->only(['id', 'name'])),
            'subcategory' => $this->whenLoaded('subcategory', fn () => $this->subcategory?->only(['id', 'name'])),
            'unit' => $this->whenLoaded('unit', fn () => $this->unit?->only(['id', 'name', 'short_name', 'allow_decimal'])),
            'category_id' => $this->category_id,
            'subcategory_id' => $this->subcategory_id,
            'unit_id' => $this->unit_id,
            // PRD-04/05: buying price and margin only for staff allowed to see them.
            'cost_price' => $this->when($canSeeCost, $this->cost_price),
            'margin_amount' => $this->when($canSeeCost, fn () => $this->marginAmount()),
            'margin_percent' => $this->when($canSeeCost, fn () => $this->marginPercent()),
            'sale_price' => $this->sale_price,
            'vat_percent' => $this->vat_percent,
            'reorder_level' => $this->reorder_level,
            'stock_qty' => $this->stock_qty,
            'is_low_stock' => $this->isLowStock(),
            'is_out_of_stock' => $this->isOutOfStock(),
            'track_expiry' => $this->track_expiry,
            'image_url' => $this->image ? Storage::disk('public')->url($this->image) : null,
            'is_active' => $this->is_active,
            'created_at' => $this->created_at,
            'extra_barcodes' => $this->whenLoaded('barcodes', fn () => $this->barcodes->map(fn ($b) => [
                'barcode' => $b->barcode, 'label' => $b->label, 'quantity' => $b->quantity,
            ])),
            // Units scanned with a pack barcode (POS adds this many).
            'scan_quantity' => $this->when(isset($this->scan_quantity), fn () => $this->scan_quantity),
            'batches' => $this->whenLoaded('batches', fn () => $this->batches->map(fn ($b) => [
                'id' => $b->id,
                'batch_no' => $b->batch_no,
                'mfg_date' => $b->mfg_date?->toDateString(),
                'expiry_date' => $b->expiry_date?->toDateString(),
                'quantity_remaining' => $b->quantity_remaining,
                'unit_cost' => $canSeeCost ? $b->unit_cost : null,
                'is_expired' => $b->isExpired(),
                'source' => $b->source,
                'created_at' => $b->created_at,
            ])),
            'price_history' => $this->when(
                $canSeeCost && $this->relationLoaded('priceHistories'),
                fn () => $this->priceHistories->map(fn ($h) => [
                    'old_cost_price' => $h->old_cost_price,
                    'new_cost_price' => $h->new_cost_price,
                    'old_sale_price' => $h->old_sale_price,
                    'new_sale_price' => $h->new_sale_price,
                    'source' => $h->source,
                    'changed_by' => $h->changedBy?->name,
                    'created_at' => $h->created_at,
                ]),
            ),
        ];
    }
}
