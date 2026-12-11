<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Purchase;
use App\Models\PurchaseReturn;
use App\Services\PurchaseService;
use App\Support\Money;
use App\Support\PaymentMethods;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PurchaseController extends Controller
{
    use ListsRecords;

    public function __construct(private PurchaseService $purchases) {}

    private function list(Request $request): Builder
    {
        return $this->applyList(Purchase::query()->with(['supplier:id,name,company', 'creator:id,name'])->withCount('items'), $request, [
            'search' => ['reference_no', 'supplier_invoice_no', 'supplier.name', 'items.product.name'],
            'filters' => [
                'supplier_id' => 'exact',
                'from' => fn (Builder $q, $v) => $q->whereDate('purchase_date', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('purchase_date', '<=', $v),
                'payment_status' => fn (Builder $q, $v) => match ($v) {
                    'paid' => $q->where('due', '<=', 0),
                    'due' => $q->where('due', '>', 0),
                    default => $q,
                },
            ],
            'sorts' => ['purchase_date', 'reference_no', 'total', 'due', 'created_at'],
            'default_sort' => '-purchase_date',
        ]);
    }

    public function index(Request $request)
    {
        $query = $this->list($request)->orderByDesc('purchases.id');
        $summary = $this->listSummary($query, 'count(*) as count, coalesce(sum(total),0) as total, coalesce(sum(paid),0) as paid, coalesce(sum(due),0) as due');
        $page = $this->paginateList($query->with(['items.batch', 'items.product:id,name'])->withExists('returns'), $request);

        // Each row says whether it can still be edited or deleted, and why not, for the list's action buttons.
        $page->getCollection()->transform(function (Purchase $p) {
            $reason = $this->purchases->editBlockReason($p);
            $row = collect($p->toArray())->except(['items', 'returns_exists'])->all();

            return $row + ['editable' => $reason === null, 'not_editable_reason' => $reason];
        });

        return response()->json($page->toArray() + ['summary' => $summary]);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'purchases', [
            'Reference' => fn (Purchase $p) => $p->reference_no,
            'Date' => fn (Purchase $p) => $p->purchase_date->toDateString(),
            'Supplier' => fn (Purchase $p) => $p->supplier?->name,
            'Supplier bill no.' => fn (Purchase $p) => $p->supplier_invoice_no,
            'Items' => fn (Purchase $p) => $p->items_count,
            'Goods total' => fn (Purchase $p) => $p->subtotal,
            'Discount' => fn (Purchase $p) => $p->discount,
            'Transport' => fn (Purchase $p) => $p->transport_cost,
            'Other cost' => fn (Purchase $p) => $p->other_cost,
            'Total' => fn (Purchase $p) => $p->total,
            'Paid' => fn (Purchase $p) => $p->paid,
            'Returned' => fn (Purchase $p) => $p->returned_total,
            'Due' => fn (Purchase $p) => $p->due,
            'Entered by' => fn (Purchase $p) => $p->creator?->name,
        ], 'Purchase report');
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request, true);
        $purchase = $this->purchases->create($data);

        return response()->json([
            'message' => "Purchase {$purchase->reference_no} saved. Stock has been added.",
            'data' => $this->detail($purchase),
        ], 201);
    }

    public function show(Purchase $purchase): JsonResponse
    {
        return response()->json(['data' => $this->detail($purchase)]);
    }

    public function update(Request $request, Purchase $purchase): JsonResponse
    {
        $data = $this->validated($request, false);
        $this->purchases->update($purchase, $data);

        return response()->json(['message' => 'Purchase updated. Stock has been recalculated.', 'data' => $this->detail($purchase->fresh())]);
    }

    public function destroy(Purchase $purchase): JsonResponse
    {
        $this->purchases->delete($purchase);

        return response()->json(['message' => 'Purchase deleted and its stock removed.']);
    }

    /** PUR-08 */
    public function storeReturn(Request $request, Purchase $purchase): JsonResponse
    {
        $data = $request->validate([
            'return_date' => ['required', 'date', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:1000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.purchase_item_id' => ['required', 'integer', Rule::exists('purchase_items', 'id')->where('purchase_id', $purchase->id)],
            'items.*.quantity' => ['required', 'numeric', 'min:0'],
        ]);
        $return = $this->purchases->returnGoods($purchase, $data['items'], $data['return_date'], $data['note'] ?? null);
        $message = "Return {$return->reference_no} saved. Stock reduced by the returned goods.";
        if (Money::cmp($return->cash_received, '0', 2) > 0) {
            $message .= " Collect {$return->cash_received} in cash from the supplier.";
        }

        return response()->json(['message' => $message, 'data' => $return->load('items.product:id,name')], 201);
    }

    /** All purchase returns, for the returns list. */
    public function returns(Request $request)
    {
        $query = $this->applyList(PurchaseReturn::query()->with(['supplier:id,name', 'purchase:id,reference_no', 'creator:id,name']), $request, [
            'search' => ['reference_no', 'supplier.name', 'purchase.reference_no'],
            'filters' => [
                'supplier_id' => 'exact',
                'from' => fn (Builder $q, $v) => $q->whereDate('return_date', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('return_date', '<=', $v),
            ],
            'sorts' => ['return_date', 'total'],
            'default_sort' => '-return_date',
        ]);
        if ($request->query('format')) {
            return $this->exportCsv($query, 'purchase-returns', [
                'Reference' => fn ($r) => $r->reference_no, 'Date' => fn ($r) => $r->return_date->toDateString(),
                'Purchase' => fn ($r) => $r->purchase?->reference_no, 'Supplier' => fn ($r) => $r->supplier?->name,
                'Value' => fn ($r) => $r->total, 'Cash received' => fn ($r) => $r->cash_received, 'Note' => fn ($r) => $r->note,
            ]);
        }

        return $this->paginateList($query, $request);
    }

    private function detail(Purchase $purchase): array
    {
        $purchase->load([
            'supplier:id,name,company,phone,balance', 'creator:id,name',
            'items.product:id,name,sku,barcode,track_expiry,unit_id', 'items.product.unit:id,short_name', 'items.unit:id,name,short_name', 'items.batch',
            'payments' => fn ($q) => $q->orderBy('payment_date'), 'returns.items.product:id,name',
        ]);
        $reason = $this->purchases->editBlockReason($purchase);
        $editable = $reason === null;

        $canSeeCost = (bool) request()->user()?->can('products.view_cost');
        $data = $purchase->toArray();
        $data['items'] = $purchase->items->map(fn ($item) => [
            'id' => $item->id,
            'product' => $item->product?->only(['id', 'name', 'sku', 'barcode', 'track_expiry']),
            'base_unit' => $item->product?->unit?->short_name,
            'unit' => $item->unit?->only(['id', 'name', 'short_name']),
            'unit_id' => $item->unit_id,
            'quantity' => $item->quantity,
            'conversion_factor' => $item->conversion_factor,
            'base_quantity' => $item->base_quantity,
            'unit_cost' => $item->unit_cost,
            'line_total' => $item->line_total,
            'landed_cost' => $canSeeCost ? $item->landed_cost : null,
            'new_sale_price' => $item->new_sale_price,
            'batch_no' => $item->batch_no,
            'mfg_date' => $item->mfg_date?->toDateString(),
            'expiry_date' => $item->expiry_date?->toDateString(),
            'returned_quantity' => $item->returned_quantity,
            'returnable_quantity' => Money::min(Money::sub($item->base_quantity, $item->returned_quantity, 3), (string) ($item->batch?->quantity_remaining ?? 0)),
        ])->all();
        $data['editable'] = $editable;
        $data['not_editable_reason'] = $reason;

        return $data;
    }

    private function validated(Request $request, bool $creating): array
    {
        return $request->validate([
            'supplier_id' => ['required', 'integer', Rule::exists('suppliers', 'id')->where('is_active', true)],
            'purchase_date' => ['required', 'date', 'before_or_equal:today'],
            'supplier_invoice_no' => ['nullable', 'string', 'max:60'],
            'discount' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'transport_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'other_cost' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'paid' => [$creating ? 'nullable' : 'prohibited', 'numeric', 'min:0', 'max:9999999999'],
            'payment_method' => ['nullable', 'required_unless:paid,null,0', Rule::in(PaymentMethods::keys())],
            'transaction_ref' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1', 'max:300'],
            'items.*.product_id' => ['required', 'integer', Rule::exists('products', 'id')],
            'items.*.unit_id' => ['nullable', 'integer', Rule::exists('units', 'id')],
            'items.*.quantity' => ['required', 'numeric', 'gt:0', 'max:99999999'],
            'items.*.unit_cost' => ['required', 'numeric', 'min:0', 'max:9999999999'],
            'items.*.new_sale_price' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'items.*.batch_no' => ['nullable', 'string', 'max:60'],
            'items.*.mfg_date' => ['nullable', 'date', 'before_or_equal:today'],
            'items.*.expiry_date' => ['nullable', 'date', 'after_or_equal:items.*.mfg_date'],
        ], [
            'supplier_id.required' => 'Choose the supplier.',
            'items.required' => 'Add at least one product.',
            'items.*.quantity.gt' => 'Enter a quantity.',
            'paid.prohibited' => 'Paid amount cannot be changed here. Use Pay supplier instead.',
            'payment_method.required_unless' => 'Choose how you paid.',
        ]);
    }
}
