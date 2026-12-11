<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Expense;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\PromoCode;
use App\Models\Purchase;
use App\Models\PurchaseReturn;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SalePayment;
use App\Models\SaleReturn;
use App\Models\SaleReturnItem;
use App\Models\Setting;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Models\Waste;
use App\Support\Money;
use App\Support\PaymentMethods;
use Carbon\Carbon;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Storage;

/**
 * Reports RPT-01..13. Voided sales never count. Dates are whole days in the shop's timezone.
 * Days and months are grouped with substr() so the same SQL runs on SQLite and MySQL.
 */
class ReportService
{
    private function sales(string $from, string $to)
    {
        return Sale::where('status', '!=', 'voided')->whereBetween('sold_at', [$from.' 00:00:00', $to.' 23:59:59']);
    }

    private function returnsIn(string $from, string $to)
    {
        return SaleReturn::whereBetween('returned_at', [$from.' 00:00:00', $to.' 23:59:59']);
    }

    /** RPT-01: totals, by cashier and by payment method. */
    public function salesSummary(string $from, string $to): array
    {
        $base = $this->sales($from, $to);
        $totals = (clone $base)->selectRaw('count(*) as bills, coalesce(sum(subtotal),0) as subtotal,
            coalesce(sum(item_discount + bill_discount),0) as discount, coalesce(sum(promo_discount),0) as promo_discount,
            coalesce(sum(vat_total),0) as vat, coalesce(sum(total),0) as total, coalesce(sum(due),0) as due')->first();
        $returns = (string) $this->returnsIn($from, $to)->sum('total');

        $byCashier = (clone $base)->join('users', 'users.id', '=', 'sales.user_id')
            ->selectRaw('users.id, users.name, count(*) as bills, sum(sales.total) as total')
            ->groupBy('users.id', 'users.name')->orderByDesc('total')->get();
        $byMethod = SalePayment::whereIn('sale_id', (clone $base)->select('id'))
            ->selectRaw('method, count(distinct sale_id) as bills, sum(amount) as total')->groupBy('method')->orderByDesc('total')->get()
            ->map(fn ($r) => ['method' => $r->method, 'label' => PaymentMethods::label($r->method), 'bills' => $r->bills, 'total' => Money::r($r->total)]);
        if (Money::cmp($totals->due, '0', 2) > 0) {
            $byMethod->push(['method' => 'due', 'label' => 'Due (not paid yet)', 'bills' => (clone $base)->where('due', '>', 0)->count(), 'total' => Money::r($totals->due)]);
        }
        $refunds = $this->returnsIn($from, $to)->whereNotNull('refund_method')->selectRaw('refund_method, sum(refund_amount) as total')->groupBy('refund_method')->pluck('total', 'refund_method');

        return [
            'bills' => (int) $totals->bills,
            'subtotal' => Money::r($totals->subtotal),
            'discount' => Money::r($totals->discount),
            'promo_discount' => Money::r($totals->promo_discount),
            'vat' => Money::r($totals->vat),
            'total' => Money::r($totals->total),
            'returns' => Money::r($returns),
            'net' => Money::sub($totals->total, $returns),
            'average_bill' => (int) $totals->bills ? Money::div($totals->total, $totals->bills) : '0.00',
            'by_cashier' => $byCashier->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'bills' => $r->bills, 'total' => Money::r($r->total)]),
            'by_method' => $byMethod->values(),
            'refunds_by_method' => collect($refunds)->map(fn ($v, $k) => ['method' => $k, 'label' => PaymentMethods::label($k), 'total' => Money::r($v)])->values(),
            'by_day' => $this->dailySeries($from, $to),
        ];
    }

    /** Sales per day: bills, total, returns, net. */
    public function dailySeries(string $from, string $to): array
    {
        $sales = $this->sales($from, $to)->selectRaw('substr(sold_at,1,10) as day, count(*) as bills, sum(total) as total')
            ->groupBy('day')->get()->keyBy('day');
        $returns = $this->returnsIn($from, $to)->selectRaw('substr(returned_at,1,10) as day, sum(total) as total')
            ->groupBy('day')->pluck('total', 'day');
        $rows = [];
        for ($d = CarbonImmutable::parse($from); $d->lte(CarbonImmutable::parse($to)); $d = $d->addDay()) {
            $key = $d->toDateString();
            $total = (string) ($sales[$key]->total ?? 0);
            $ret = (string) ($returns[$key] ?? 0);
            $rows[] = ['date' => $key, 'bills' => (int) ($sales[$key]->bills ?? 0), 'total' => Money::r($total), 'returns' => Money::r($ret), 'net' => Money::sub($total, $ret)];
        }

        return $rows;
    }

    /** RPT-02: every day of a month, plus the 12 months of its year. */
    public function monthly(int $year, int $month): array
    {
        $start = CarbonImmutable::create($year, $month, 1);
        $days = $this->dailySeries($start->toDateString(), $start->endOfMonth()->toDateString());
        $net = array_reduce($days, fn ($c, $d) => Money::add($c, $d['net']), '0');
        $activeDays = count(array_filter($days, fn ($d) => $d['bills'] > 0));

        $sales = $this->sales("{$year}-01-01", "{$year}-12-31")->selectRaw('substr(sold_at,1,7) as month, count(*) as bills, sum(total) as total')
            ->groupBy('month')->get()->keyBy('month');
        $returns = $this->returnsIn("{$year}-01-01", "{$year}-12-31")->selectRaw('substr(returned_at,1,7) as month, sum(total) as total')
            ->groupBy('month')->pluck('total', 'month');
        $months = [];
        for ($m = 1; $m <= 12; $m++) {
            $key = sprintf('%04d-%02d', $year, $m);
            $total = (string) ($sales[$key]->total ?? 0);
            $months[] = ['month' => $key, 'label' => Carbon::create($year, $m, 1)->format('M'), 'bills' => (int) ($sales[$key]->bills ?? 0),
                'total' => Money::r($total), 'returns' => Money::r($returns[$key] ?? 0), 'net' => Money::sub($total, $returns[$key] ?? 0)];
        }

        return [
            'days' => $days,
            'months' => $months,
            'month_net' => $net,
            'month_bills' => array_sum(array_column($days, 'bills')),
            'average_per_day' => $activeDays ? Money::div($net, $activeDays) : '0.00',
            'year_net' => array_reduce($months, fn ($c, $m) => Money::add($c, $m['net']), '0'),
        ];
    }

    /**
     * RPT-03 / RPT-04: products by quantity, revenue or profit, returns taken off.
     * Revenue is what customers paid without VAT (after all discounts).
     */
    public function productRanking(string $from, string $to, string $by = 'quantity', int $limit = 20, ?int $categoryId = null): array
    {
        $saleIds = $this->sales($from, $to)->select('id');
        $rows = SaleItem::whereIn('sale_id', $saleIds)
            ->join('products', 'products.id', '=', 'sale_items.product_id')
            ->leftJoin('categories', 'categories.id', '=', 'products.category_id')
            ->when($categoryId, fn ($q) => $q->where('products.category_id', $categoryId))
            ->selectRaw('products.id, products.name, products.sku, categories.name as category,
                sum(sale_items.quantity) as qty, sum(sale_items.returned_quantity) as returned_qty,
                sum(sale_items.line_total - sale_items.bill_discount_share) as revenue, sum(sale_items.cost_total) as cost,
                sum((sale_items.line_total - sale_items.bill_discount_share) * sale_items.returned_quantity / sale_items.quantity) as returned_revenue,
                sum(sale_items.cost_price * sale_items.returned_quantity) as returned_cost')
            ->groupBy('products.id', 'products.name', 'products.sku', 'categories.name')
            ->get()
            ->map(function ($r) {
                $qty = Money::sub($r->qty, $r->returned_qty, 3);
                $revenue = Money::sub($r->revenue, $r->returned_revenue);
                $cost = Money::sub($r->cost, $r->returned_cost);

                return ['id' => $r->id, 'name' => $r->name, 'sku' => $r->sku, 'category' => $r->category, 'quantity' => $qty,
                    'revenue' => $revenue, 'cost' => $cost, 'profit' => Money::sub($revenue, $cost),
                    'margin_percent' => Money::cmp($revenue, '0', 2) > 0 ? Money::div(bcmul(Money::sub($revenue, $cost), '100', 4), $revenue) : null];
            })
            ->filter(fn ($r) => Money::cmp($r['quantity'], '0') > 0)
            ->sortByDesc(fn ($r) => (float) $r[$by === 'quantity' ? 'quantity' : $by])
            ->values();

        $categories = $rows->groupBy('category')->map(fn ($items, $name) => [
            'category' => $name ?: 'No category',
            'quantity' => Money::r($items->sum(fn ($i) => (float) $i['quantity']), 3),
            'revenue' => array_reduce($items->all(), fn ($c, $i) => Money::add($c, $i['revenue']), '0'),
            'profit' => array_reduce($items->all(), fn ($c, $i) => Money::add($c, $i['profit']), '0'),
        ])->sortByDesc(fn ($c) => (float) $c[$by === 'quantity' ? 'quantity' : $by])->values();

        return ['products' => $rows->take($limit)->values(), 'categories' => $categories];
    }

    /**
     * RPT-05 Profit & Loss.
     *   Net sales   = sales − discounts (promo too) − returns        (all without VAT)
     *   COGS        = cost of goods sold at the time of sale − cost of returned goods
     *   Net profit  = Net sales − COGS − expenses − waste
     */
    public function profitAndLoss(string $from, string $to): array
    {
        $s = $this->sales($from, $to)->selectRaw('coalesce(sum(subtotal),0) as gross, coalesce(sum(item_discount + bill_discount),0) as discount,
            coalesce(sum(promo_discount),0) as promo, coalesce(sum(vat_total),0) as vat, coalesce(sum(rounding),0) as rounding,
            coalesce(sum(cost_total),0) as cost')->first();

        $returnsValue = '0';
        $returnsVat = '0';
        $returnsCost = '0';
        $returnIds = $this->returnsIn($from, $to)->select('id');
        foreach (SaleReturnItem::whereIn('sale_return_id', $returnIds)->with('saleItem')->get() as $ri) {
            $item = $ri->saleItem;
            $paidValue = Money::add(Money::sub($item->line_total, $item->bill_discount_share), $item->vat_amount);
            $vat = Money::cmp($paidValue, '0', 2) > 0 ? Money::div(bcmul((string) $ri->amount, (string) $item->vat_amount, 8), $paidValue) : '0';
            $returnsVat = Money::add($returnsVat, $vat);
            $returnsValue = Money::add($returnsValue, Money::sub($ri->amount, $vat));
            $returnsCost = Money::add($returnsCost, $ri->cost_total);
        }

        $discounts = Money::add($s->discount, $s->promo);
        $netSales = Money::add(Money::sub(Money::sub($s->gross, $discounts), $returnsValue), $s->rounding);
        $cogs = Money::sub($s->cost, $returnsCost);
        $grossProfit = Money::sub($netSales, $cogs);

        $expenses = Expense::whereBetween('expense_date', [$from, $to.' 23:59:59'])
            ->join('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->selectRaw('expense_categories.name, sum(expenses.amount) as total')->groupBy('expense_categories.name')->orderByDesc('total')->get()
            ->map(fn ($r) => ['category' => $r->name, 'total' => Money::r($r->total)]);
        $expenseTotal = array_reduce($expenses->all(), fn ($c, $e) => Money::add($c, $e['total']), '0');

        $wasteByReason = Waste::whereBetween('waste_date', [$from, $to.' 23:59:59'])->selectRaw('reason, sum(total_cost) as total')->groupBy('reason')->pluck('total', 'reason');
        $wasteTotal = Money::r($wasteByReason->sum());

        $netProfit = Money::sub(Money::sub($grossProfit, $expenseTotal), $wasteTotal);

        return [
            'gross_sales' => Money::r($s->gross),
            'discounts' => $discounts,
            'promo_discounts' => Money::r($s->promo),
            'returns' => $returnsValue,
            'rounding' => Money::r($s->rounding),
            'net_sales' => $netSales,
            'cogs' => $cogs,
            'gross_profit' => $grossProfit,
            'gross_margin_percent' => Money::cmp($netSales, '0', 2) > 0 ? Money::div(bcmul($grossProfit, '100', 4), $netSales) : null,
            'expenses' => $expenses,
            'expense_total' => $expenseTotal,
            'waste' => collect($wasteByReason)->map(fn ($v, $k) => ['reason' => $k, 'total' => Money::r($v)])->values(),
            'waste_total' => $wasteTotal,
            'net_profit' => $netProfit,
            'vat_collected' => Money::sub($s->vat, $returnsVat),
        ];
    }

    /** RPT-06: purchases by supplier and by day. */
    public function purchases(string $from, string $to, ?int $supplierId = null): array
    {
        $base = Purchase::whereBetween('purchase_date', [$from, $to.' 23:59:59'])->when($supplierId, fn ($q) => $q->where('supplier_id', $supplierId));
        $t = (clone $base)->selectRaw('count(*) as count, coalesce(sum(total),0) as total, coalesce(sum(paid),0) as paid, coalesce(sum(due),0) as due, coalesce(sum(returned_total),0) as returned, coalesce(sum(discount),0) as discount, coalesce(sum(transport_cost + other_cost),0) as costs')->first();
        $bySupplier = (clone $base)->join('suppliers', 'suppliers.id', '=', 'purchases.supplier_id')
            ->selectRaw('suppliers.id, suppliers.name, count(*) as count, sum(purchases.total) as total, sum(purchases.paid) as paid, sum(purchases.due) as due, sum(purchases.returned_total) as returned')
            ->groupBy('suppliers.id', 'suppliers.name')->orderByDesc('total')->get()
            ->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'count' => $r->count, 'total' => Money::r($r->total), 'paid' => Money::r($r->paid), 'due' => Money::r($r->due), 'returned' => Money::r($r->returned)]);
        $byDay = (clone $base)->selectRaw('substr(purchase_date,1,10) as day, count(*) as count, sum(total) as total')->groupBy('day')->orderBy('day')->get()
            ->map(fn ($r) => ['date' => $r->day, 'count' => $r->count, 'total' => Money::r($r->total)]);

        return [
            'count' => (int) $t->count, 'total' => Money::r($t->total), 'paid' => Money::r($t->paid), 'due' => Money::r($t->due),
            'returned' => Money::r($t->returned), 'discount' => Money::r($t->discount), 'costs' => Money::r($t->costs),
            'by_supplier' => $bySupplier, 'by_day' => $byDay,
        ];
    }

    /** RPT-07: per supplier: balance before the period, purchases, payments, returns, and due now. */
    public function suppliers(string $from, string $to, ?string $search = null): array
    {
        $rows = [];
        $suppliers = Supplier::query()->when($search, fn ($q) => $q->where('name', 'like', "%{$search}%"))->orderBy('name')->get();
        foreach ($suppliers as $s) {
            $sumP = fn ($a, $b) => (string) Purchase::where('supplier_id', $s->id)->whereBetween('purchase_date', [$a, $b.' 23:59:59'])->sum('total');
            $sumPay = fn ($a, $b) => (string) SupplierPayment::where('supplier_id', $s->id)->whereBetween('payment_date', [$a, $b.' 23:59:59'])->sum('amount');
            $sumRet = fn ($a, $b) => (string) PurchaseReturn::where('supplier_id', $s->id)->whereBetween('return_date', [$a, $b.' 23:59:59'])->selectRaw('coalesce(sum(total - cash_received),0) as v')->value('v');
            $opening = Money::sub(Money::sub(Money::add($s->opening_balance, $sumP('1900-01-01', $this->dayBefore($from))), $sumPay('1900-01-01', $this->dayBefore($from))), $sumRet('1900-01-01', $this->dayBefore($from)));
            $purchases = $sumP($from, $to);
            $payments = $sumPay($from, $to);
            $returns = $sumRet($from, $to);
            $closing = Money::sub(Money::sub(Money::add($opening, $purchases), $payments), $returns);
            if (Money::isZero($opening, 2) && Money::isZero($purchases, 2) && Money::isZero($payments, 2) && Money::isZero($returns, 2) && Money::isZero($closing, 2)) {
                continue;
            }
            $rows[] = ['id' => $s->id, 'name' => $s->name, 'company' => $s->company, 'phone' => $s->phone, 'opening' => $opening,
                'purchases' => Money::r($purchases), 'payments' => Money::r($payments), 'returns' => Money::r($returns), 'closing' => $closing, 'current_due' => (string) $s->balance];
        }

        return ['rows' => $rows, 'totals' => $this->sumColumns($rows, ['opening', 'purchases', 'payments', 'returns', 'closing', 'current_due'])];
    }

    /** RPT-09: expenses by category and by month. */
    public function expenses(string $from, string $to): array
    {
        $base = Expense::whereBetween('expense_date', [$from, $to.' 23:59:59']);
        $byCategory = (clone $base)->join('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->selectRaw('expense_categories.id, expense_categories.name, count(*) as count, sum(expenses.amount) as total')
            ->groupBy('expense_categories.id', 'expense_categories.name')->orderByDesc('total')->get()
            ->map(fn ($r) => ['id' => $r->id, 'category' => $r->name, 'count' => $r->count, 'total' => Money::r($r->total)]);
        $byMonth = (clone $base)->selectRaw('substr(expense_date,1,7) as month, sum(amount) as total')->groupBy('month')->orderBy('month')->get()
            ->map(fn ($r) => ['month' => $r->month, 'total' => Money::r($r->total)]);

        return ['total' => Money::r((clone $base)->sum('amount')), 'count' => (clone $base)->count(), 'by_category' => $byCategory, 'by_month' => $byMonth];
    }

    /** RPT-10: customers who owe money. */
    public function customerDues(?string $search = null): array
    {
        $rows = Customer::where('due', '>', 0)->when($search, fn ($q) => $q->where(fn ($w) => $w->where('name', 'like', "%{$search}%")->orWhere('phone', 'like', "%{$search}%")))
            ->withMax(['sales as last_sale_at' => fn ($q) => $q->where('status', '!=', 'voided')], 'sold_at')
            ->withMax('payments as last_payment_at', 'payment_date')
            ->orderByDesc('due')->get()
            ->map(fn (Customer $c) => ['id' => $c->id, 'name' => $c->name, 'phone' => $c->phone, 'due' => (string) $c->due, 'due_limit' => (string) $c->due_limit,
                'last_sale_at' => $c->last_sale_at, 'last_payment_at' => $c->last_payment_at,
                'oldest_unpaid' => Sale::where('customer_id', $c->id)->where('due', '>', 0)->where('status', '!=', 'voided')->min('sold_at')]);

        return ['rows' => $rows, 'total' => array_reduce($rows->all(), fn ($c, $r) => Money::add($c, $r['due']), '0'), 'count' => $rows->count()];
    }

    /** RPT-11: waste by reason and by product. */
    public function waste(string $from, string $to): array
    {
        $base = Waste::whereBetween('waste_date', [$from, $to.' 23:59:59']);
        $byReason = (clone $base)->selectRaw('reason, count(*) as count, sum(total_cost) as total')->groupBy('reason')->orderByDesc('total')->get()
            ->map(fn ($r) => ['reason' => $r->reason, 'count' => $r->count, 'total' => Money::r($r->total)]);
        $byProduct = (clone $base)->join('products', 'products.id', '=', 'wastes.product_id')
            ->selectRaw('products.id, products.name, sum(wastes.quantity) as quantity, sum(wastes.total_cost) as total')
            ->groupBy('products.id', 'products.name')->orderByDesc('total')->limit(50)->get()
            ->map(fn ($r) => ['id' => $r->id, 'name' => $r->name, 'quantity' => Money::r($r->quantity, 3), 'total' => Money::r($r->total)]);

        return ['total' => Money::r((clone $base)->sum('total_cost')), 'count' => (clone $base)->count(), 'by_reason' => $byReason, 'by_product' => $byProduct];
    }

    /** RPT-12: expired and soon-to-expire stock by bucket. */
    public function expiry(): array
    {
        $today = today();
        $buckets = [
            'expired' => [null, $today->copy()->subDay()],
            'within_7' => [$today, $today->copy()->addDays(7)],
            'within_30' => [$today->copy()->addDays(8), $today->copy()->addDays(30)],
            'within_60' => [$today->copy()->addDays(31), $today->copy()->addDays(60)],
        ];
        $out = [];
        foreach ($buckets as $key => [$a, $b]) {
            $q = ProductBatch::where('quantity_remaining', '>', 0)->whereNotNull('expiry_date')
                ->when($a, fn ($q) => $q->where('expiry_date', '>=', $a->toDateString()))
                ->where('expiry_date', '<=', $b->toDateString().' 23:59:59');
            $out[$key] = ['batches' => (clone $q)->count(), 'quantity' => Money::r((clone $q)->sum('quantity_remaining'), 3),
                'value' => Money::r((clone $q)->selectRaw('coalesce(sum(quantity_remaining * unit_cost),0) as v')->value('v'))];
        }

        return $out;
    }

    /** RPT-13: how each promo code performed. */
    public function promos(string $from, string $to): array
    {
        $rows = $this->sales($from, $to)->whereNotNull('promo_code_id')
            ->selectRaw('promo_code_id, count(*) as uses, sum(promo_discount) as discount, sum(total) as sales, count(distinct customer_id) as customers')
            ->groupBy('promo_code_id')->get()->keyBy('promo_code_id');
        $codes = PromoCode::whereIn('id', $rows->keys())->get()->keyBy('id');

        $list = $rows->map(fn ($r, $id) => [
            'id' => $id, 'code' => $codes[$id]->code ?? '?', 'description' => $codes[$id]->description ?? null,
            'type' => $codes[$id]->type ?? null, 'value' => $codes[$id]->value ?? null,
            'uses' => (int) $r->uses, 'customers' => (int) $r->customers, 'discount' => Money::r($r->discount), 'sales' => Money::r($r->sales),
            'total_uses' => $codes[$id]->used_count ?? null, 'usage_limit' => $codes[$id]->usage_limit ?? null,
        ])->sortByDesc('uses')->values();

        return ['rows' => $list, 'totals' => $this->sumColumns($list->all(), ['discount', 'sales']) + ['uses' => $list->sum('uses')]];
    }

    /** DSH-01 */
    public function dashboard(bool $withMoney, bool $withProfit): array
    {
        $today = today()->toDateString();
        $todaySales = $this->sales($today, $today);
        $nearDays = (int) Setting::get('stock', 'near_expiry_days', 30);

        $data = [
            'low_stock' => Product::where('is_active', true)->where('stock_qty', '>', 0)->where('reorder_level', '>', 0)->whereColumn('stock_qty', '<=', 'reorder_level')->count(),
            'out_of_stock' => Product::where('is_active', true)->where('stock_qty', '<=', 0)->count(),
            'near_expiry' => ProductBatch::where('quantity_remaining', '>', 0)->whereBetween('expiry_date', [$today, today()->addDays($nearDays)->toDateString().' 23:59:59'])->count(),
            'expired' => ProductBatch::where('quantity_remaining', '>', 0)->whereNotNull('expiry_date')->where('expiry_date', '<', $today)->count(),
            'near_expiry_days' => $nearDays,
            'products' => Product::where('is_active', true)->count(),
            'bills_today' => (clone $todaySales)->count(),
            // The few products closest to running out (out of stock first), for the dashboard's "Running low" card.
            'low_stock_items' => Product::with('unit:id,short_name')
                ->where('is_active', true)
                ->where(fn ($q) => $q->where('stock_qty', '<=', 0)
                    ->orWhere(fn ($q) => $q->where('reorder_level', '>', 0)->whereColumn('stock_qty', '<=', 'reorder_level')))
                ->orderByRaw('case when stock_qty <= 0 then 0 else 1 end')->orderBy('stock_qty')
                ->limit(5)->get(['id', 'name', 'sku', 'unit_id', 'stock_qty', 'reorder_level', 'image'])
                ->map(fn (Product $p) => [
                    'id' => $p->id, 'name' => $p->name, 'sku' => $p->sku, 'unit' => $p->unit?->short_name,
                    'stock_qty' => $p->stock_qty, 'reorder_level' => $p->reorder_level,
                    'image_url' => $p->image ? Storage::disk('public')->url($p->image) : null,
                ]),
        ];

        if ($withMoney) {
            $returnsToday = (string) $this->returnsIn($today, $today)->sum('total');
            $data += [
                'sales_today' => Money::sub((string) (clone $todaySales)->sum('total'), $returnsToday),
                'returns_today' => Money::r($returnsToday),
                'supplier_due' => Money::r(Supplier::where('balance', '>', 0)->sum('balance')),
                'customer_due' => Money::r(Customer::where('due', '>', 0)->sum('due')),
                'expenses_today' => Money::r(Expense::whereDate('expense_date', $today)->sum('amount')),
                'last_7_days' => $this->dailySeries(today()->subDays(6)->toDateString(), $today),
                'payments_today' => $this->salesSummary($today, $today)['by_method'],
                'top_products' => $this->productRanking(today()->subDays(6)->toDateString(), $today, 'quantity', 5)['products'],
                'recent_sales' => Sale::with('customer:id,name')->latest('sold_at')->latest('id')->limit(6)->get(['id', 'invoice_no', 'customer_id', 'total', 'due', 'status', 'sold_at']),
            ];
        }
        if ($withProfit) {
            $pl = $this->profitAndLoss($today, $today);
            $data['profit_today'] = $pl['gross_profit'];
            $data['net_profit_today'] = $pl['net_profit'];
        }

        return $data;
    }

    private function dayBefore(string $date): string
    {
        return Carbon::parse($date)->subDay()->toDateString();
    }

    /** @param  list<array<string, mixed>>  $rows */
    private function sumColumns(array $rows, array $columns): array
    {
        $totals = [];
        foreach ($columns as $c) {
            $totals[$c] = array_reduce($rows, fn ($sum, $r) => Money::add($sum, $r[$c]), '0');
        }

        return $totals;
    }
}
