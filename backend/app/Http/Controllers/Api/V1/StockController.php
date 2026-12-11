<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\Setting;
use App\Models\StockAdjustment;
use App\Models\StockMovement;
use App\Services\StockService;
use App\Support\Audit;
use App\Support\Money;
use App\Support\Numbering;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class StockController extends Controller
{
    use ListsRecords;

    public const MOVEMENT_TYPES = [
        'purchase' => 'Purchase', 'purchase_return' => 'Returned to supplier', 'purchase_edit' => 'Purchase edited',
        'purchase_delete' => 'Purchase deleted', 'sale' => 'Sale', 'sale_return' => 'Customer return',
        'sale_void' => 'Sale cancelled', 'adjustment' => 'Stock correction', 'waste' => 'Waste',
    ];

    public const ADJUST_REASONS = [
        'count_difference' => 'Count difference', 'lost' => 'Lost / stolen', 'found' => 'Found extra',
        'opening' => 'Opening stock', 'other' => 'Other',
    ];

    /** INV-05 / RPT-08: current stock and its value at cost. */
    private function stockList(Request $request): Builder
    {
        return $this->applyList(Product::query()->with(['category:id,name', 'unit:id,short_name'])
            ->select('products.*')
            ->selectRaw('(select max(created_at) from stock_movements sm where sm.product_id = products.id and sm.type = ?) as last_sold_at', ['sale']), $request, [
                'search' => ['name', 'sku', 'barcode'],
                'filters' => [
                    'category_id' => 'exact',
                    'is_active' => 'bool',
                    'status' => fn (Builder $q, $v) => match ($v) {
                        'out' => $q->where('stock_qty', '<=', 0),
                        'low' => $q->where('stock_qty', '>', 0)->where('reorder_level', '>', 0)->whereColumn('stock_qty', '<=', 'reorder_level'),
                        'in' => $q->where('stock_qty', '>', 0),
                        // Slow moving: in stock but nothing sold in the last 30 days.
                        'slow' => $q->where('stock_qty', '>', 0)->whereNotExists(fn ($s) => $s->from('stock_movements')
                            ->whereColumn('stock_movements.product_id', 'products.id')->where('type', 'sale')
                            ->where('created_at', '>=', now()->subDays(30))),
                        default => $q,
                    },
                ],
                'sorts' => ['name', 'stock_qty', 'cost_price', 'sale_price'],
                'default_sort' => 'name',
            ]);
    }

    public function index(Request $request)
    {
        abort_unless($request->user()->can('stock.view'), 403);
        $canSeeCost = $request->user()->can('products.view_cost');
        $query = $this->stockList($request);
        $summary = $this->listSummary($query, 'count(*) as products, coalesce(sum(case when stock_qty > 0 then stock_qty * cost_price else 0 end),0) as cost_value, coalesce(sum(case when stock_qty > 0 then stock_qty * sale_price else 0 end),0) as sale_value, sum(case when stock_qty <= 0 then 1 else 0 end) as out_count, sum(case when stock_qty > 0 and reorder_level > 0 and stock_qty <= reorder_level then 1 else 0 end) as low_count');
        if (! $canSeeCost) {
            unset($summary['cost_value']);
        }
        $page = $this->paginateList($query, $request);
        $page->getCollection()->transform(fn (Product $p) => $this->stockRow($p, $canSeeCost));

        return response()->json($page->toArray() + ['summary' => $summary]);
    }

    public function export(Request $request)
    {
        $canSeeCost = $request->user()->can('products.view_cost');
        $columns = [
            'Product' => fn (Product $p) => $p->name,
            'SKU' => fn (Product $p) => $p->sku,
            'Category' => fn (Product $p) => $p->category?->name,
            'Stock' => fn (Product $p) => $p->stock_qty,
            'Unit' => fn (Product $p) => $p->unit?->short_name,
            'Reorder level' => fn (Product $p) => $p->reorder_level,
            'Status' => fn (Product $p) => $p->isOutOfStock() ? 'Out of stock' : ($p->isLowStock() ? 'Low' : 'OK'),
            'Last sold' => fn (Product $p) => $p->last_sold_at,
        ];
        if ($canSeeCost) {
            $columns['Cost price'] = fn (Product $p) => $p->cost_price;
            $columns['Stock value (cost)'] = fn (Product $p) => Money::mul(Money::max('0', (string) $p->stock_qty), $p->cost_price);
        }
        $columns['Sale price'] = fn (Product $p) => $p->sale_price;
        $columns['Stock value (sale)'] = fn (Product $p) => Money::mul(Money::max('0', (string) $p->stock_qty), $p->sale_price);

        return $this->exportCsv($this->stockList($request), 'stock-report', $columns, 'Stock report');
    }

    private function stockRow(Product $p, bool $canSeeCost): array
    {
        $qty = Money::max('0', (string) $p->stock_qty);

        return [
            'id' => $p->id,
            'name' => $p->name,
            'sku' => $p->sku,
            'barcode' => $p->barcode,
            'category' => $p->category?->name,
            'unit' => $p->unit?->short_name,
            'stock_qty' => $p->stock_qty,
            'reorder_level' => $p->reorder_level,
            'is_low_stock' => $p->isLowStock(),
            'is_out_of_stock' => $p->isOutOfStock(),
            'track_expiry' => $p->track_expiry,
            'cost_price' => $canSeeCost ? $p->cost_price : null,
            'sale_price' => $p->sale_price,
            'cost_value' => $canSeeCost ? Money::mul($qty, $p->cost_price) : null,
            'sale_value' => Money::mul($qty, $p->sale_price),
            'last_sold_at' => $p->last_sold_at,
            'is_active' => $p->is_active,
        ];
    }

    /** INV-02: every stock change. */
    private function movementList(Request $request): Builder
    {
        return $this->applyList(StockMovement::query()->with(['product:id,name,sku', 'product.unit:id,short_name', 'batch:id,batch_no,expiry_date', 'user:id,name']), $request, [
            'search' => ['reference_no', 'note', 'product.name', 'product.sku'],
            'filters' => [
                'product_id' => 'exact',
                'type' => 'exact',
                'user_id' => 'exact',
                'from' => fn (Builder $q, $v) => $q->whereDate('created_at', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('created_at', '<=', $v),
            ],
            'sorts' => ['created_at', 'quantity'],
            'default_sort' => '-created_at',
        ]);
    }

    public function movements(Request $request)
    {
        $query = $this->movementList($request)->orderByDesc('stock_movements.id');
        if ($request->query('format')) {
            return $this->exportCsv($query, 'stock-movements', [
                'Date' => fn (StockMovement $m) => $m->created_at,
                'Product' => fn (StockMovement $m) => $m->product?->name,
                'Type' => fn (StockMovement $m) => self::MOVEMENT_TYPES[$m->type] ?? $m->type,
                'Quantity' => fn (StockMovement $m) => $m->quantity,
                'Stock after' => fn (StockMovement $m) => $m->balance_after,
                'Batch' => fn (StockMovement $m) => $m->batch?->batch_no,
                'Reference' => fn (StockMovement $m) => $m->reference_no,
                'Note' => fn (StockMovement $m) => $m->note,
                'By' => fn (StockMovement $m) => $m->user?->name,
            ], 'Stock movements');
        }

        return $this->paginateList($query, $request);
    }

    /** RPT-12 / EXY-05: batches still in stock, by expiry. */
    private function batchList(Request $request): Builder
    {
        $nearDays = (int) Setting::get('stock', 'near_expiry_days', 30);

        return $this->applyList(ProductBatch::query()->with(['product:id,name,sku,unit_id,sale_price', 'product.unit:id,short_name'])
            ->where('quantity_remaining', '>', 0), $request, [
                'search' => ['batch_no', 'product.name', 'product.sku'],
                'filters' => [
                    'product_id' => 'exact',
                    'expiry' => fn (Builder $q, $v) => match ($v) {
                        'expired' => $q->whereNotNull('expiry_date')->where('expiry_date', '<', today()->toDateString()),
                        'near' => $q->whereBetween('expiry_date', [today()->toDateString(), today()->addDays($nearDays)->toDateString().' 23:59:59']),
                        '7', '30', '60' => $q->whereBetween('expiry_date', [today()->toDateString(), today()->addDays((int) $v)->toDateString().' 23:59:59']),
                        'dated' => $q->whereNotNull('expiry_date'),
                        default => $q,
                    },
                ],
                'sorts' => ['expiry_date', 'quantity_remaining', 'created_at'],
                'default_sort' => 'expiry_date',
            ]);
    }

    public function batches(Request $request)
    {
        $canSeeCost = $request->user()->can('products.view_cost');
        $query = $this->batchList($request);
        if ($request->query('format')) {
            $columns = [
                'Product' => fn (ProductBatch $b) => $b->product?->name,
                'Batch' => fn (ProductBatch $b) => $b->batch_no,
                'Made on' => fn (ProductBatch $b) => $b->mfg_date?->toDateString(),
                'Expires on' => fn (ProductBatch $b) => $b->expiry_date?->toDateString(),
                'Days left' => fn (ProductBatch $b) => $b->expiry_date ? (int) today()->diffInDays($b->expiry_date, false) : null,
                'Quantity' => fn (ProductBatch $b) => $b->quantity_remaining,
                'Unit' => fn (ProductBatch $b) => $b->product?->unit?->short_name,
            ];
            if ($canSeeCost) {
                $columns['Value (cost)'] = fn (ProductBatch $b) => Money::mul($b->quantity_remaining, $b->unit_cost);
            }

            return $this->exportCsv($query, 'expiry-report', $columns, 'Expiry report');
        }
        $summary = $this->listSummary($query, 'count(*) as batches, coalesce(sum(quantity_remaining * unit_cost),0) as cost_value');
        if (! $canSeeCost) {
            unset($summary['cost_value']);
        }
        $page = $this->paginateList($query, $request);
        $page->getCollection()->transform(fn (ProductBatch $b) => [
            'id' => $b->id,
            'product' => $b->product?->only(['id', 'name', 'sku']),
            'unit' => $b->product?->unit?->short_name,
            'batch_no' => $b->batch_no,
            'mfg_date' => $b->mfg_date?->toDateString(),
            'expiry_date' => $b->expiry_date?->toDateString(),
            'days_left' => $b->expiry_date ? (int) today()->diffInDays($b->expiry_date, false) : null,
            'is_expired' => $b->isExpired(),
            'quantity_remaining' => $b->quantity_remaining,
            'unit_cost' => $canSeeCost ? $b->unit_cost : null,
            'value' => $canSeeCost ? Money::mul($b->quantity_remaining, $b->unit_cost) : null,
            'source' => $b->source,
        ]);

        return response()->json($page->toArray() + ['summary' => $summary]);
    }

    /** INV-03: stock corrections. */
    private function adjustmentList(Request $request): Builder
    {
        return $this->applyList(StockAdjustment::query()->with(['product:id,name,sku', 'product.unit:id,short_name', 'batch:id,batch_no', 'creator:id,name']), $request, [
            'search' => ['reference_no', 'note', 'product.name'],
            'filters' => [
                'product_id' => 'exact',
                'reason' => 'exact',
                'direction' => fn (Builder $q, $v) => $v === 'in' ? $q->where('quantity', '>', 0) : $q->where('quantity', '<', 0),
                'from' => fn (Builder $q, $v) => $q->whereDate('adjustment_date', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('adjustment_date', '<=', $v),
            ],
            'sorts' => ['adjustment_date', 'quantity', 'created_at'],
            'default_sort' => '-adjustment_date',
        ]);
    }

    public function adjustments(Request $request)
    {
        $query = $this->adjustmentList($request)->orderByDesc('stock_adjustments.id');
        if ($request->query('format')) {
            return $this->exportCsv($query, 'stock-adjustments', [
                'Reference' => fn ($a) => $a->reference_no, 'Date' => fn ($a) => $a->adjustment_date->toDateString(),
                'Product' => fn ($a) => $a->product?->name, 'Batch' => fn ($a) => $a->batch?->batch_no,
                'Change' => fn ($a) => $a->quantity, 'Reason' => fn ($a) => self::ADJUST_REASONS[$a->reason] ?? $a->reason,
                'Note' => fn ($a) => $a->note, 'By' => fn ($a) => $a->creator?->name,
            ], 'Stock corrections');
        }

        return $this->paginateList($query, $request);
    }

    public function adjust(Request $request, StockService $stock): JsonResponse
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer', Rule::exists('products', 'id')],
            'direction' => ['required', Rule::in(['in', 'out'])],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'reason' => ['required', Rule::in(array_keys(self::ADJUST_REASONS))],
            'adjustment_date' => ['required', 'date', 'before_or_equal:today'],
            'unit_cost' => ['nullable', 'numeric', 'min:0'],
            'batch_id' => ['nullable', 'integer', Rule::exists('product_batches', 'id')->where('product_id', $request->input('product_id'))],
            'batch_no' => ['nullable', 'string', 'max:60'],
            'expiry_date' => ['nullable', 'date'],
            'note' => ['required_if:reason,other', 'nullable', 'string', 'max:1000'],
        ], ['note.required_if' => 'Please write why the stock is being changed.']);

        $product = Product::findOrFail($data['product_id']);
        if (! Product::find($data['product_id'])->unit->allow_decimal && floor((float) $data['quantity']) != (float) $data['quantity']) {
            return response()->json(['message' => 'This product is counted in whole numbers.', 'errors' => ['quantity' => ['Use a whole number for this product.']]], 422);
        }

        $adjustment = DB::transaction(function () use ($data, $product, $stock) {
            $qty = Money::r($data['quantity'], 3);
            $cost = $data['unit_cost'] ?? (string) $product->cost_price;
            $adjustment = StockAdjustment::create([
                'reference_no' => Numbering::next('ADJ'),
                'product_id' => $product->id,
                'adjustment_date' => $data['adjustment_date'],
                'quantity' => $data['direction'] === 'in' ? $qty : '-'.$qty,
                'unit_cost' => $cost,
                'reason' => $data['reason'],
                'note' => $data['note'] ?? null,
                'created_by' => auth()->id(),
            ]);

            if ($data['direction'] === 'in') {
                if ($product->track_expiry && empty($data['expiry_date'])) {
                    throw ValidationException::withMessages(['expiry_date' => ['This product tracks expiry: enter the expiry date.']]);
                }
                $batch = $stock->receive($product, $qty, (string) $cost, 'adjustment', $adjustment, $adjustment->reference_no, [
                    'batch_no' => $data['batch_no'] ?? null,
                    'expiry_date' => $data['expiry_date'] ?? null,
                ], $data['note'] ?? null, $data['reason'] === 'opening' ? 'opening' : 'adjustment');
                $adjustment->update(['batch_id' => $batch->id]);
                // Opening stock with no cost on file sets the product's cost.
                if (Money::isZero($product->cost_price, 2) && ! empty($data['unit_cost'])) {
                    $product->refresh()->forceFill(['cost_price' => Money::r($data['unit_cost'])])->saveQuietly();
                }
            } else {
                $taken = $stock->consume($product, $qty, 'adjustment', $adjustment, $adjustment->reference_no, $data['batch_id'] ?? null, allowExpired: true, allowNegative: false, note: $data['note'] ?? null);
                $adjustment->update([
                    'batch_id' => count($taken) === 1 ? $taken[0]['batch_id'] : ($data['batch_id'] ?? null),
                    'unit_cost' => $taken ? Money::div(array_sum(array_map(fn ($t) => (float) bcmul($t['quantity'], $t['unit_cost'], 4), $taken)), $qty, 4) : $cost,
                ]);
            }

            Audit::log('stock.adjusted', ($data['direction'] === 'in' ? 'Added ' : 'Removed ').Money::qty($qty)." of {$product->name} (".self::ADJUST_REASONS[$data['reason']].')', $adjustment, $data);

            return $adjustment;
        });

        return response()->json([
            'message' => 'Stock corrected. '.$product->name.' now has '.Money::qty($product->fresh()->stock_qty).'.',
            'data' => $adjustment,
        ], 201);
    }

    public function options(): JsonResponse
    {
        return response()->json(['movement_types' => self::MOVEMENT_TYPES, 'adjust_reasons' => self::ADJUST_REASONS]);
    }
}
