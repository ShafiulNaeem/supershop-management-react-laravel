<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Http\Requests\ProductRequest;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Models\ProductPriceHistory;
use App\Support\Audit;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

class ProductController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(Product::query()->with(['category:id,name', 'subcategory:id,name', 'unit:id,name,short_name,allow_decimal']), $request, [
            'search' => ['name', 'sku', 'barcode', 'brand'],
            'filters' => [
                'category_id' => 'exact',
                'subcategory_id' => 'exact',
                'unit_id' => 'exact',
                'is_active' => 'bool',
                'track_expiry' => 'bool',
                // "Needs buying": out of stock, or at/below a reorder level that was set.
                'low_stock' => fn (Builder $q, $v) => filter_var($v, FILTER_VALIDATE_BOOLEAN)
                    ? $q->where(fn (Builder $w) => $w->where('stock_qty', '<=', 0)
                        ->orWhere(fn (Builder $l) => $l->where('reorder_level', '>', 0)->whereColumn('stock_qty', '<=', 'reorder_level')))
                    : null,
            ],
            'sorts' => ['name', 'sku', 'sale_price', 'cost_price', 'stock_qty', 'created_at'],
            'default_sort' => 'name',
        ]);
    }

    public function index(Request $request)
    {
        return ProductResource::collection($this->paginateList($this->list($request), $request));
    }

    public function export(Request $request)
    {
        $canSeeCost = $request->user()->can('products.view_cost');
        $columns = [
            'Name' => fn (Product $p) => $p->name,
            'SKU' => fn (Product $p) => $p->sku,
            'Barcode' => fn (Product $p) => $p->barcode,
            'Category' => fn (Product $p) => $p->category?->name,
            'Subcategory' => fn (Product $p) => $p->subcategory?->name,
            'Brand' => fn (Product $p) => $p->brand,
            'Description' => fn (Product $p) => $p->description,
            'Unit' => fn (Product $p) => $p->unit?->short_name,
        ];
        if ($canSeeCost) {
            $columns['Cost price'] = fn (Product $p) => $p->cost_price;
        }
        $columns['Sale price'] = fn (Product $p) => $p->sale_price;
        if ($canSeeCost) {
            $columns['Margin %'] = fn (Product $p) => $p->marginPercent();
        }
        $columns += [
            'VAT %' => fn (Product $p) => $p->vat_percent,
            'Stock' => fn (Product $p) => $p->stock_qty,
            'Reorder level' => fn (Product $p) => $p->reorder_level,
            'Tracks expiry' => fn (Product $p) => $p->track_expiry ? 'Yes' : 'No',
            'Status' => fn (Product $p) => $p->is_active ? 'Active' : 'Inactive',
        ];

        return $this->exportCsv($this->list($request), 'products', $columns);
    }

    /** POS-01: find an active product by its scanned barcode (main or pack barcode). */
    public function findByBarcode(string $code)
    {
        $found = Product::findByAnyBarcode($code);
        if (! $found) {
            return response()->json(['message' => "No product found for barcode {$code}."], 404);
        }
        [$product, $quantity] = $found;
        $product->load(['unit:id,name,short_name,allow_decimal', 'category:id,name']);
        $product->scan_quantity = $quantity;

        return new ProductResource($product);
    }

    public function store(ProductRequest $request): JsonResponse
    {
        $data = $this->productData($request);
        $product = DB::transaction(function () use ($data, $request) {
            $product = Product::create($data);
            $this->syncBarcodes($product, $request);

            return $product;
        });

        return $this->saved($product, 'Product added.', 201);
    }

    public function show(Product $product)
    {
        return new ProductResource($product->load([
            'category:id,name', 'subcategory:id,name', 'unit:id,name,short_name,allow_decimal', 'barcodes',
            'batches' => fn ($q) => $q->where('quantity_remaining', '!=', 0)->orderByRaw('expiry_date is null')->orderBy('expiry_date')->orderBy('id'),
            'priceHistories' => fn ($q) => $q->with('changedBy:id,name')->limit(20),
        ]));
    }

    public function update(ProductRequest $request, Product $product): JsonResponse
    {
        $data = $this->productData($request, $product);

        $saleChanged = bccomp((string) $data['sale_price'], (string) $product->sale_price, 2) !== 0;
        if ($saleChanged && ! $request->user()->can('products.change_price')) {
            return response()->json([
                'message' => 'You are not allowed to change the selling price.',
                'errors' => ['sale_price' => ['You are not allowed to change the selling price.']],
            ], 422);
        }

        DB::transaction(function () use ($product, $data, $request) {
            $oldCost = (string) $product->cost_price;
            $oldSale = (string) $product->sale_price;
            $product->update($data);
            $this->syncBarcodes($product, $request);

            // PRD-05: keep a history of every price change.
            if (bccomp($oldCost, (string) $product->cost_price, 2) !== 0 || bccomp($oldSale, (string) $product->sale_price, 2) !== 0) {
                Audit::log('price.changed', "Changed prices of {$product->name}: cost {$oldCost} → {$product->cost_price}, sale {$oldSale} → {$product->sale_price}", $product, [
                    'old_cost_price' => $oldCost, 'new_cost_price' => (string) $product->cost_price,
                    'old_sale_price' => $oldSale, 'new_sale_price' => (string) $product->sale_price,
                ]);
                ProductPriceHistory::create([
                    'product_id' => $product->id,
                    'old_cost_price' => $oldCost,
                    'new_cost_price' => $product->cost_price,
                    'old_sale_price' => $oldSale,
                    'new_sale_price' => $product->sale_price,
                    'source' => 'manual',
                    'changed_by' => $request->user()->id,
                ]);
            }
        });

        return $this->saved($product, 'Product updated.');
    }

    public function destroy(Product $product): JsonResponse
    {
        if ($product->isInUse()) {
            return response()->json([
                'message' => 'This product has stock or past purchases/sales, so it cannot be deleted. Turn it off instead.',
            ], 422);
        }
        if ($product->image) {
            Storage::disk('public')->delete($product->image);
        }
        $product->delete();

        return response()->json(['message' => 'Product deleted.']);
    }

    private function syncBarcodes(Product $product, ProductRequest $request): void
    {
        if (! $request->has('extra_barcodes')) {
            return;
        }
        $product->barcodes()->delete();
        foreach ($request->validated('extra_barcodes') ?? [] as $row) {
            $product->barcodes()->create([
                'barcode' => $row['barcode'],
                'label' => $row['label'] ?? null,
                'quantity' => $row['quantity'],
            ]);
        }
    }

    private function productData(ProductRequest $request, ?Product $product = null): array
    {
        $data = $request->safe()->except(['image', 'extra_barcodes']);

        // Staff who cannot see the buying price cannot set it either.
        if (! $request->user()->can('products.view_cost')) {
            unset($data['cost_price']);
        }
        $data['vat_percent'] ??= 0;
        $data['reorder_level'] ??= 0;

        if ($request->hasFile('image')) {
            if ($product?->image) {
                Storage::disk('public')->delete($product->image);
            }
            $data['image'] = $request->file('image')->store('products', 'public');
        }

        return $data;
    }

    private function saved(Product $product, string $message, int $status = 200): JsonResponse
    {
        $product->refresh()->load(['category:id,name', 'subcategory:id,name', 'unit:id,name,short_name,allow_decimal', 'barcodes']);
        $warnings = [];
        if (bccomp((string) $product->sale_price, (string) $product->cost_price, 2) < 0) {
            $warnings[] = 'The selling price is lower than the buying price. You will lose money on each sale.';
        }

        return response()->json([
            'message' => $message,
            'warnings' => $warnings,
            'data' => new ProductResource($product),
        ], $status);
    }
}
