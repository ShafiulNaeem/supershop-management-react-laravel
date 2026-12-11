<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\Waste;
use App\Services\StockService;
use App\Support\Audit;
use App\Support\Money;
use App\Support\Numbering;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

/** WST-01..04: damaged, rotten, broken and expired goods, valued at cost. */
class WasteController extends Controller
{
    use ListsRecords;

    public const REASONS = ['expired' => 'Expired', 'damaged' => 'Damaged', 'rotten' => 'Rotten', 'broken' => 'Broken', 'other' => 'Other'];

    private function list(Request $request): Builder
    {
        return $this->applyList(Waste::query()->with(['product:id,name,sku,unit_id', 'product.unit:id,short_name', 'batch:id,batch_no,expiry_date', 'creator:id,name']), $request, [
            'search' => ['reference_no', 'note', 'product.name', 'product.sku'],
            'filters' => [
                'product_id' => 'exact',
                'reason' => 'exact',
                'from' => fn (Builder $q, $v) => $q->whereDate('waste_date', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('waste_date', '<=', $v),
            ],
            'sorts' => ['waste_date', 'quantity', 'total_cost', 'created_at'],
            'default_sort' => '-waste_date',
        ]);
    }

    public function index(Request $request)
    {
        return $this->paginateWithSummary($this->list($request)->orderByDesc('wastes.id'), $request,
            'count(*) as count, coalesce(sum(total_cost),0) as total_cost');
    }

    public function export(Request $request)
    {
        $query = $this->list($request);
        $total = $this->listSummary($query, 'coalesce(sum(total_cost),0) as total')['total'];

        return ListsRecords::exportRows($query->lazy(500), 'waste-report', [
            'Reference' => fn (Waste $w) => $w->reference_no,
            'Date' => fn (Waste $w) => $w->waste_date->toDateString(),
            'Product' => fn (Waste $w) => $w->product?->name,
            'Batch' => fn (Waste $w) => $w->batch?->batch_no,
            'Expiry' => fn (Waste $w) => $w->batch?->expiry_date?->toDateString(),
            'Quantity' => fn (Waste $w) => $w->quantity,
            'Unit' => fn (Waste $w) => $w->product?->unit?->short_name,
            'Reason' => fn (Waste $w) => self::REASONS[$w->reason] ?? $w->reason,
            'Cost per unit' => fn (Waste $w) => Money::r($w->unit_cost),
            'Loss' => fn (Waste $w) => $w->total_cost,
            'Note' => fn (Waste $w) => $w->note,
            'Entered by' => fn (Waste $w) => $w->creator?->name,
        ], 'Waste report', ['Total loss' => Money::r($total)]);
    }

    public function store(Request $request, StockService $stock): JsonResponse
    {
        $data = $request->validate([
            'product_id' => ['required', 'integer', Rule::exists('products', 'id')],
            'batch_id' => ['nullable', 'integer', Rule::exists('product_batches', 'id')->where('product_id', $request->input('product_id'))],
            'waste_date' => ['required', 'date', 'before_or_equal:today'],
            'quantity' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'reason' => ['required', Rule::in(array_keys(self::REASONS))],
            'note' => ['nullable', 'string', 'max:1000'],
            'image' => ['nullable', 'image', 'max:4096'],
        ], ['quantity.gt' => 'Enter how much was wasted.', 'image.max' => 'The photo must be 4 MB or smaller.']);

        $product = Product::with('unit')->findOrFail($data['product_id']);
        if (! $product->unit->allow_decimal && floor((float) $data['quantity']) != (float) $data['quantity']) {
            return response()->json(['message' => 'Please fix the highlighted fields.', 'errors' => ['quantity' => ['This product is counted in whole numbers.']]], 422);
        }
        if ($product->track_expiry && empty($data['batch_id']) && $product->batches()->where('quantity_remaining', '>', 0)->count() > 1) {
            return response()->json(['message' => 'Please fix the highlighted fields.', 'errors' => ['batch_id' => ['Choose which batch was wasted.']]], 422);
        }

        $waste = DB::transaction(function () use ($data, $product, $stock, $request) {
            $qty = Money::r($data['quantity'], 3);
            $waste = Waste::create([
                'reference_no' => Numbering::next('WST'),
                'product_id' => $product->id,
                'batch_id' => $data['batch_id'] ?? null,
                'waste_date' => $data['waste_date'],
                'quantity' => $qty,
                'unit_cost' => 0,
                'total_cost' => 0,
                'reason' => $data['reason'],
                'note' => $data['note'] ?? null,
                'image' => $request->hasFile('image') ? $request->file('image')->store('wastes', 'public') : null,
                'created_by' => auth()->id(),
            ]);
            // WST-02: stock goes down; expired batches can be wasted.
            $taken = $stock->consume($product, $qty, 'waste', $waste, $waste->reference_no, $data['batch_id'] ?? null, allowExpired: true, allowNegative: false, note: self::REASONS[$data['reason']]);
            // WST-03: valued at the cost of the batches it came from.
            $total = '0';
            foreach ($taken as $t) {
                $total = bcadd($total, bcmul($t['quantity'], $t['unit_cost'], 6), 6);
            }
            $waste->update([
                'batch_id' => $data['batch_id'] ?? (count($taken) === 1 ? $taken[0]['batch_id'] : null),
                'unit_cost' => Money::div($total, $qty, 4),
                'total_cost' => Money::r($total),
            ]);
            Audit::log('waste.created', 'Wasted '.Money::qty($qty)." of {$product->name} (".self::REASONS[$data['reason']].", loss {$waste->total_cost})", $waste);

            return $waste;
        });

        return response()->json(['message' => "Waste saved. Loss: {$waste->total_cost}.", 'data' => $waste], 201);
    }

    public function show(Waste $waste): JsonResponse
    {
        $waste->load(['product:id,name,sku', 'batch', 'creator:id,name']);
        $data = $waste->toArray();
        $data['image_url'] = $waste->image ? Storage::disk('public')->url($waste->image) : null;

        return response()->json(['data' => $data]);
    }

    /** Only the note, reason and photo can change; quantity changes need delete and re-entry. */
    public function update(Request $request, Waste $waste): JsonResponse
    {
        $data = $request->validate([
            'reason' => ['required', Rule::in(array_keys(self::REASONS))],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        $waste->update($data);

        return response()->json(['message' => 'Waste updated.', 'data' => $waste]);
    }

    /** Undo a wrong entry: the stock goes back into the same batch. */
    public function destroy(Waste $waste, StockService $stock): JsonResponse
    {
        DB::transaction(function () use ($waste, $stock) {
            $movements = $waste->product->movements()->where('reference_type', $waste->getMorphClass())->where('reference_id', $waste->id)->get();
            foreach ($movements as $m) {
                $stock->restore($waste->product, $m->batch_id, ltrim((string) $m->quantity, '-'), (string) $m->unit_cost, 'waste', $waste, $waste->reference_no, 'Waste entry deleted');
            }
            if ($waste->image) {
                Storage::disk('public')->delete($waste->image);
            }
            Audit::log('waste.deleted', "Deleted waste {$waste->reference_no} of {$waste->product->name}; stock put back", $waste, $waste->only(['quantity', 'total_cost']));
            $waste->delete();
        });

        return response()->json(['message' => 'Waste entry deleted and stock put back.']);
    }

    /** WST-04: one click to waste everything left in an expired batch. */
    public function wasteExpiredBatch(ProductBatch $batch, StockService $stock): JsonResponse
    {
        if (! $batch->isExpired() || Money::cmp($batch->quantity_remaining, '0') <= 0) {
            return response()->json(['message' => 'This batch is not expired or has nothing left.'], 422);
        }
        $request = request()->merge([
            'product_id' => $batch->product_id, 'batch_id' => $batch->id, 'waste_date' => today()->toDateString(),
            'quantity' => (string) $batch->quantity_remaining, 'reason' => 'expired',
            'note' => 'Expired on '.$batch->expiry_date->toDateString(),
        ]);

        return $this->store($request, $stock);
    }

    public function reasons(): JsonResponse
    {
        return response()->json(['data' => self::REASONS]);
    }
}
