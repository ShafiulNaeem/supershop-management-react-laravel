<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Category;
use App\Models\Product;
use App\Models\Sale;
use App\Models\SaleReturn;
use App\Models\Setting;
use App\Models\Shift;
use App\Services\SaleService;
use App\Support\Money;
use App\Support\PaymentMethods;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class SaleController extends Controller
{
    use ListsRecords;

    public function __construct(private SaleService $sales) {}

    private function list(Request $request): Builder
    {
        $query = Sale::query()->with(['customer:id,name,phone', 'cashier:id,name', 'payments:id,sale_id,method,amount'])->withCount('items');
        // Staff who can only sell see their own bills.
        if (! $request->user()->can('sales.export') && ! $request->user()->can('reports.view')) {
            $query->where('user_id', $request->user()->id);
        }

        return $this->applyList($query, $request, [
            'search' => ['invoice_no', 'promo_code', 'customer.name', 'customer.phone'],
            'filters' => [
                'status' => 'exact',
                'customer_id' => 'exact',
                'user_id' => 'exact',
                'shift_id' => 'exact',
                'from' => fn (Builder $q, $v) => $q->whereDate('sold_at', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('sold_at', '<=', $v),
                'method' => fn (Builder $q, $v) => $q->whereHas('payments', fn ($p) => $p->where('method', $v)),
                'payment_status' => fn (Builder $q, $v) => $v === 'due' ? $q->where('due', '>', 0) : $q->where('due', '<=', 0),
            ],
            'sorts' => ['sold_at', 'invoice_no', 'total', 'due'],
            'default_sort' => '-sold_at',
        ]);
    }

    public function index(Request $request)
    {
        $query = $this->list($request)->orderByDesc('sales.id');

        return $this->paginateWithSummary($query, $request, "count(*) as count,
            coalesce(sum(case when status != 'voided' then total else 0 end),0) as total,
            coalesce(sum(case when status != 'voided' then returned_total else 0 end),0) as returned,
            coalesce(sum(case when status != 'voided' then due else 0 end),0) as due");
    }

    /** RPT-01 export: every invoice in the filter. */
    public function export(Request $request)
    {
        $query = $this->list($request);
        $sum = $this->listSummary($query, "coalesce(sum(case when status != 'voided' then total else 0 end),0) as total, coalesce(sum(case when status != 'voided' then returned_total else 0 end),0) as returned");

        return ListsRecords::exportRows($query->lazy(500), 'sales', [
            'Invoice' => fn (Sale $s) => $s->invoice_no,
            'Date & time' => fn (Sale $s) => $s->sold_at,
            'Customer' => fn (Sale $s) => $s->customer?->name ?? 'Walk-in',
            'Cashier' => fn (Sale $s) => $s->cashier?->name,
            'Items' => fn (Sale $s) => $s->items_count,
            'Subtotal' => fn (Sale $s) => $s->subtotal,
            'Discount' => fn (Sale $s) => Money::add($s->item_discount, $s->bill_discount),
            'Promo' => fn (Sale $s) => $s->promo_code ? "{$s->promo_code} (−{$s->promo_discount})" : '',
            'VAT' => fn (Sale $s) => $s->vat_total,
            'Total' => fn (Sale $s) => $s->total,
            'Paid by' => fn (Sale $s) => $s->payments->map(fn ($p) => PaymentMethods::label($p->method).' '.$p->amount)->implode(', '),
            'Due' => fn (Sale $s) => $s->due,
            'Returned' => fn (Sale $s) => $s->returned_total,
            'Status' => fn (Sale $s) => ucfirst(str_replace('_', ' ', $s->status)),
        ], 'Sales report', ['Total sales' => Money::r($sum['total']), 'Returns' => Money::r($sum['returned']), 'Net sales' => Money::sub($sum['total'], $sum['returned'])]);
    }

    /** POS screen data: settings and payment methods in one call. */
    public function posBootstrap(Request $request): JsonResponse
    {
        $shift = Shift::where('user_id', $request->user()->id)->whereNull('closed_at')->latest('id')->first();

        return response()->json([
            'payment_methods' => Setting::get('pos', 'payment_methods'),
            'pos' => Setting::allGrouped()['pos'],
            'shift' => $shift,
            'can_discount_over_limit' => $request->user()->can('sales.discount_over_limit'),
            // For the product grid's category filter: active categories that have something to sell.
            'categories' => Category::where('is_active', true)
                ->withCount(['products' => fn ($q) => $q->where('is_active', true)])
                ->with(['subcategories' => fn ($q) => $q->where('is_active', true)->orderBy('name')
                    ->withCount(['products' => fn ($p) => $p->where('is_active', true)])])
                ->orderBy('name')->get()
                ->filter(fn (Category $c) => $c->products_count > 0)
                ->map(fn (Category $c) => [
                    'id' => $c->id, 'name' => $c->name, 'image_url' => $c->image_url, 'products_count' => $c->products_count,
                    'subcategories' => $c->subcategories->filter(fn ($sc) => $sc->products_count > 0)
                        ->map(fn ($sc) => ['id' => $sc->id, 'name' => $sc->name, 'products_count' => $sc->products_count])->values(),
                ])
                ->values(),
        ]);
    }

    /** POS-03: find products by name/SKU/barcode for the counter. */
    public function searchProducts(Request $request): JsonResponse
    {
        $term = trim((string) $request->query('q', ''));
        if (mb_strlen($term) < 1) {
            return response()->json(['data' => []]);
        }
        $today = today()->toDateString();
        $products = Product::with(['unit:id,short_name,allow_decimal', 'category:id,name', 'subcategory:id,name'])
            ->where('is_active', true)
            ->where(fn ($q) => $this->matchTerm($q, $term))
            ->withSum(['batches as sellable_qty' => fn ($q) => $q->where('quantity_remaining', '>', 0)
                ->where(fn ($w) => $w->whereNull('expiry_date')->orWhere('expiry_date', '>=', $today))], 'quantity_remaining')
            // Name starts with it, then name contains it, then the rest (code, category or subcategory match).
            ->orderByRaw('case when name like ? then 0 when name like ? then 1 else 2 end', ["{$term}%", "%{$term}%"])->orderBy('name')
            ->limit(30)->get();

        return response()->json(['data' => $products->map(fn (Product $p) => $this->posProduct($p))]);
    }

    /**
     * The POS product grid: active products, a page at a time, optionally in one category and/or matching a
     * search. In stock first, then by name. Sellable and expired stock come from two sums, not a query per item.
     */
    public function catalog(Request $request): JsonResponse
    {
        $request->validate([
            'category_id' => ['nullable', 'integer'],
            'subcategory_id' => ['nullable', 'integer'],
            'q' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $term = trim((string) $request->query('q', ''));
        $today = today()->toDateString();
        $page = Product::with(['unit:id,short_name,allow_decimal', 'category:id,name', 'subcategory:id,name'])
            ->where('is_active', true)
            ->when($request->filled('category_id'), fn ($q) => $q->where('category_id', $request->integer('category_id')))
            ->when($request->filled('subcategory_id'), fn ($q) => $q->where('subcategory_id', $request->integer('subcategory_id')))
            ->when($term !== '', fn ($q) => $q->where(fn ($w) => $this->matchTerm($w, $term)))
            ->withSum(['batches as sellable_qty' => fn ($q) => $q->where('quantity_remaining', '>', 0)
                ->where(fn ($w) => $w->whereNull('expiry_date')->orWhere('expiry_date', '>=', $today))], 'quantity_remaining')
            ->withSum(['batches as expired_sum' => fn ($q) => $q->where('quantity_remaining', '>', 0)
                ->whereNotNull('expiry_date')->where('expiry_date', '<', $today)], 'quantity_remaining')
            ->orderByRaw('case when stock_qty > 0 then 0 else 1 end')->orderBy('name')
            ->paginate($request->integer('per_page', 30));

        return response()->json([
            'data' => collect($page->items())->map(fn (Product $p) => $this->posProduct($p)),
            'meta' => ['current_page' => $page->currentPage(), 'last_page' => $page->lastPage(), 'total' => $page->total()],
        ]);
    }

    /** POS-01: scanned code → product, with pack quantity (PRD-08). */
    public function scan(string $code): JsonResponse
    {
        $found = Product::findByAnyBarcode($code);
        if (! $found) {
            return response()->json(['message' => "No product found for barcode {$code}."], 404);
        }
        [$product, $qty] = $found;
        $product->load('unit:id,short_name,allow_decimal');
        $product->loadSum(['batches as sellable_qty' => fn ($q) => $q->where('quantity_remaining', '>', 0)
            ->where(fn ($w) => $w->whereNull('expiry_date')->orWhere('expiry_date', '>=', today()->toDateString()))], 'quantity_remaining');

        return response()->json(['data' => $this->posProduct($product) + ['scan_quantity' => $qty]]);
    }

    /** A POS search word matches the product's name, SKU, barcode start, or its category or subcategory name. */
    private function matchTerm(Builder $query, string $term): void
    {
        $query->where('name', 'like', "%{$term}%")
            ->orWhere('sku', 'like', "%{$term}%")
            ->orWhere('barcode', 'like', "{$term}%")
            ->orWhereHas('category', fn ($c) => $c->where('name', 'like', "%{$term}%"))
            ->orWhereHas('subcategory', fn ($c) => $c->where('name', 'like', "%{$term}%"));
    }

    private function posProduct(Product $p): array
    {
        $expired = ! $p->track_expiry ? '0' : (array_key_exists('expired_sum', $p->getAttributes())
            ? (string) ($p->expired_sum ?? 0)
            : (string) $p->batches()->where('quantity_remaining', '>', 0)->whereNotNull('expiry_date')->where('expiry_date', '<', today()->toDateString())->sum('quantity_remaining'));

        return [
            'id' => $p->id,
            'name' => $p->name,
            'sku' => $p->sku,
            'barcode' => $p->barcode,
            'category_id' => $p->category_id,
            'category' => $p->category?->name,
            'subcategory_id' => $p->subcategory_id,
            'subcategory' => $p->subcategory?->name,
            'sale_price' => $p->sale_price,
            'vat_percent' => $p->vat_percent,
            'unit' => $p->unit?->short_name,
            'allow_decimal' => (bool) $p->unit?->allow_decimal,
            'stock_qty' => $p->stock_qty,
            'sellable_qty' => Money::r($p->sellable_qty ?? 0, 3),
            'expired_qty' => Money::r($expired, 3),
            'image_url' => $p->image ? Storage::disk('public')->url($p->image) : null,
        ];
    }

    /** Live totals for the cart without saving. */
    public function preview(Request $request): JsonResponse
    {
        $data = $this->validatedCart($request, false);
        $calc = $this->sales->calculate($data, false);

        return response()->json($this->calcPayload($calc));
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validatedCart($request, true);
        $sale = $this->sales->checkout($data);
        $sale->increment('print_count');

        return response()->json([
            'message' => "Sale {$sale->invoice_no} completed.",
            'data' => $this->invoice($sale->fresh()),
        ], 201);
    }

    public function show(Sale $sale): JsonResponse
    {
        $this->authorizeOwn($sale);

        return response()->json(['data' => $this->invoice($sale)]);
    }

    /** PRN-05: reprint marks the copy. */
    public function reprint(Sale $sale): JsonResponse
    {
        $this->authorizeOwn($sale);
        $sale->increment('print_count');

        return response()->json(['data' => $this->invoice($sale->fresh(), true)]);
    }

    /** POS-10: find a bill by invoice number (typed or scanned from the receipt barcode). */
    public function findByInvoice(string $invoiceNo): JsonResponse
    {
        $sale = Sale::where('invoice_no', trim($invoiceNo))->first();
        if (! $sale) {
            return response()->json(['message' => "No bill found with number {$invoiceNo}."], 404);
        }

        return response()->json(['data' => $this->invoice($sale)]);
    }

    public function storeReturn(Request $request, Sale $sale): JsonResponse
    {
        $data = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.sale_item_id' => ['required', 'integer', Rule::exists('sale_items', 'id')->where('sale_id', $sale->id)],
            'items.*.quantity' => ['required', 'numeric', 'min:0'],
            'refund_method' => ['nullable', Rule::in(PaymentMethods::keys())],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);
        $return = $this->sales->returnItems($sale, $data['items'], $data['refund_method'] ?? 'cash', $data['reason'] ?? null);
        $message = "Return {$return->reference_no} saved. Stock is back on the shelf.";
        if (Money::cmp($return->refund_amount, '0', 2) > 0) {
            $message .= " Give back {$return->refund_amount} (".PaymentMethods::label($return->refund_method).').';
        }
        if (Money::cmp($return->due_reduced, '0', 2) > 0) {
            $message .= " Customer's due reduced by {$return->due_reduced}.";
        }

        return response()->json(['message' => $message, 'data' => $this->returnReceipt($return)], 201);
    }

    public function returns(Request $request)
    {
        $query = $this->applyList(SaleReturn::query()->with(['sale:id,invoice_no,customer_id', 'sale.customer:id,name', 'creator:id,name'])->withCount('items'), $request, [
            'search' => ['reference_no', 'reason', 'sale.invoice_no'],
            'filters' => [
                'from' => fn (Builder $q, $v) => $q->whereDate('returned_at', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('returned_at', '<=', $v),
                'refund_method' => 'exact',
            ],
            'sorts' => ['returned_at', 'total'],
            'default_sort' => '-returned_at',
        ]);
        if ($request->query('format')) {
            return $this->exportCsv($query, 'sale-returns', [
                'Reference' => fn ($r) => $r->reference_no, 'Date' => fn ($r) => $r->returned_at,
                'Invoice' => fn ($r) => $r->sale?->invoice_no, 'Customer' => fn ($r) => $r->sale?->customer?->name ?? 'Walk-in',
                'Value' => fn ($r) => $r->total, 'Due reduced' => fn ($r) => $r->due_reduced, 'Refunded' => fn ($r) => $r->refund_amount,
                'Refund by' => fn ($r) => $r->refund_method ? PaymentMethods::label($r->refund_method) : '', 'Reason' => fn ($r) => $r->reason,
                'By' => fn ($r) => $r->creator?->name,
            ], 'Customer returns');
        }

        return $this->paginateWithSummary($query, $request, 'count(*) as count, coalesce(sum(total),0) as total, coalesce(sum(refund_amount),0) as refunded');
    }

    public function showReturn(SaleReturn $saleReturn): JsonResponse
    {
        return response()->json(['data' => $this->returnReceipt($saleReturn)]);
    }

    public function void(Request $request, Sale $sale): JsonResponse
    {
        $data = $request->validate(['reason' => ['required', 'string', 'min:3', 'max:255']], ['reason.required' => 'Write why this sale is being cancelled.']);
        $sale = $this->sales->void($sale, $data['reason']);

        return response()->json(['message' => "Sale {$sale->invoice_no} cancelled. Stock is back.", 'data' => $this->invoice($sale)]);
    }

    private function authorizeOwn(Sale $sale): void
    {
        $user = request()->user();
        abort_unless($sale->user_id === $user->id || $user->can('sales.export') || $user->can('reports.view') || $user->can('sales.return'), 403, 'You can only open your own bills.');
    }

    private function validatedCart(Request $request, bool $forCheckout): array
    {
        return $request->validate([
            'customer_id' => ['nullable', 'integer', Rule::exists('customers', 'id')->where('is_active', true)],
            'items' => ['required', 'array', 'min:1', 'max:500'],
            'items.*.product_id' => ['required', 'integer'],
            'items.*.quantity' => ['required', 'numeric', 'gt:0', 'max:999999'],
            'items.*.discount_type' => ['nullable', Rule::in(['amount', 'percent'])],
            'items.*.discount_value' => ['nullable', 'numeric', 'min:0'],
            'bill_discount_type' => ['nullable', Rule::in(['amount', 'percent'])],
            'bill_discount_value' => ['nullable', 'numeric', 'min:0'],
            'promo_code' => ['nullable', 'string', 'max:40'],
            'payments' => [$forCheckout ? 'present' : 'nullable', 'array', 'max:10'],
            'payments.*.method' => ['required', Rule::in(PaymentMethods::keys())],
            'payments.*.amount' => ['required', 'numeric', 'gt:0', 'max:9999999999'],
            'payments.*.transaction_ref' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
        ], [
            'items.required' => 'The cart is empty.',
            'items.*.quantity.gt' => 'Quantity must be more than zero.',
        ]);
    }

    private function calcPayload(array $calc): array
    {
        return [
            'subtotal' => $calc['subtotal'],
            'item_discount' => $calc['item_discount'],
            'bill_discount' => $calc['bill_discount'],
            'promo_code' => $calc['promo']?->code,
            'promo_discount' => $calc['promo_discount'],
            'vat_total' => $calc['vat_total'],
            'rounding' => $calc['rounding'],
            'total' => $calc['total'],
            'lines' => array_map(fn ($l) => [
                'product_id' => $l['product']->id, 'gross' => $l['gross'], 'discount' => $l['discount'],
                'net' => $l['net'], 'vat_amount' => $l['vat_amount'],
            ], $calc['lines']),
        ];
    }

    /** Everything the receipt needs (PRN-02). */
    private function invoice(Sale $sale, bool $reprint = false): array
    {
        $sale->load(['items', 'payments', 'customer:id,name,phone,due', 'cashier:id,name', 'returns.items', 'voidedBy:id,name']);
        $canSeeCost = (bool) request()->user()?->can('products.view_cost');

        return [
            'id' => $sale->id,
            'invoice_no' => $sale->invoice_no,
            'sold_at' => $sale->sold_at,
            'status' => $sale->status,
            'reprint' => $reprint || $sale->print_count > 1,
            'print_count' => $sale->print_count,
            'customer' => $sale->customer,
            'cashier' => $sale->cashier?->name,
            'items' => $sale->items->map(fn ($i) => [
                'id' => $i->id,
                'product_id' => $i->product_id,
                'name' => $i->product_name,
                'quantity' => $i->quantity,
                'unit_price' => $i->unit_price,
                'discount' => $i->discount,
                'vat_percent' => $i->vat_percent,
                'vat_amount' => $i->vat_amount,
                'line_total' => $i->line_total,
                'paid_value' => Money::add(Money::sub($i->line_total, $i->bill_discount_share), $i->vat_amount),
                'returned_quantity' => $i->returned_quantity,
                'cost_total' => $canSeeCost ? $i->cost_total : null,
            ]),
            'subtotal' => $sale->subtotal,
            'item_discount' => $sale->item_discount,
            'bill_discount' => $sale->bill_discount,
            'promo_code' => $sale->promo_code,
            'promo_discount' => $sale->promo_discount,
            'vat_total' => $sale->vat_total,
            'rounding' => $sale->rounding,
            'total' => $sale->total,
            'tendered' => $sale->tendered,
            'paid' => $sale->paid,
            'change' => $sale->change,
            'due' => $sale->due,
            'returned_total' => $sale->returned_total,
            'cost_total' => $canSeeCost ? $sale->cost_total : null,
            'payments' => $sale->payments->map(fn ($p) => [
                'method' => $p->method, 'label' => PaymentMethods::label($p->method), 'amount' => $p->amount, 'transaction_ref' => $p->transaction_ref,
            ]),
            'returns' => $sale->returns->map(fn ($r) => $r->only(['id', 'reference_no', 'returned_at', 'total', 'refund_amount', 'due_reduced', 'refund_method', 'reason'])),
            'void_reason' => $sale->void_reason,
            'voided_by' => $sale->voidedBy?->name,
            'voided_at' => $sale->voided_at,
            'note' => $sale->note,
        ];
    }

    private function returnReceipt(SaleReturn $return): array
    {
        $return->load(['items.saleItem:id,product_name,unit_price', 'sale:id,invoice_no,customer_id', 'sale.customer:id,name,phone', 'creator:id,name']);

        return [
            'id' => $return->id,
            'reference_no' => $return->reference_no,
            'invoice_no' => $return->sale?->invoice_no,
            'sale_id' => $return->sale_id,
            'customer' => $return->sale?->customer,
            'returned_at' => $return->returned_at,
            'items' => $return->items->map(fn ($i) => ['name' => $i->saleItem?->product_name, 'quantity' => $i->quantity, 'amount' => $i->amount]),
            'total' => $return->total,
            'due_reduced' => $return->due_reduced,
            'refund_amount' => $return->refund_amount,
            'refund_method' => $return->refund_method ? PaymentMethods::label($return->refund_method) : null,
            'reason' => $return->reason,
            'cashier' => $return->creator?->name,
        ];
    }
}
