<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Services\ReportService;
use App\Support\Money;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * RPT-01..13. Every report takes from/to (whole days) and answers JSON, or a file with ?format=xlsx|pdf|csv
 * (needs reports.export). Profit figures need reports.view_profit.
 */
class ReportController extends Controller
{
    public function __construct(private ReportService $reports) {}

    /** @return array{0: string, 1: string} */
    private function range(Request $request, string $default = 'month'): array
    {
        $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ], ['to.after_or_equal' => 'The end date must be on or after the start date.']);
        $from = $request->query('from') ?: ($default === 'today' ? today()->toDateString() : today()->startOfMonth()->toDateString());
        $to = $request->query('to') ?: today()->toDateString();

        return [Carbon::parse($from)->toDateString(), Carbon::parse($to)->toDateString()];
    }

    private function wantsFile(Request $request): bool
    {
        if (! $request->query('format')) {
            return false;
        }
        abort_unless($request->user()->can('reports.export'), 403, 'You are not allowed to download reports.');

        return true;
    }

    private function title(string $name, string $from, string $to): string
    {
        return $from === $to ? "{$name} ({$from})" : "{$name} ({$from} to {$to})";
    }

    public function sales(Request $request)
    {
        [$from, $to] = $this->range($request, 'today');
        $data = $this->reports->salesSummary($from, $to);
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['by_day'], "sales-report-{$from}-{$to}", [
                'Date' => fn ($r) => $r['date'], 'Bills' => fn ($r) => $r['bills'], 'Sales' => fn ($r) => $r['total'],
                'Returns' => fn ($r) => $r['returns'], 'Net' => fn ($r) => $r['net'],
            ], $this->title('Sales report', $from, $to), [
                'Bills' => $data['bills'], 'Discount' => $data['discount'], 'Promo discount' => $data['promo_discount'], 'VAT' => $data['vat'],
                'Total sales' => $data['total'], 'Returns' => $data['returns'], 'Net sales' => $data['net'],
            ] + collect($data['by_method'])->mapWithKeys(fn ($m) => ['Paid by '.$m['label'] => $m['total']])->all()
              + collect($data['by_cashier'])->mapWithKeys(fn ($c) => ['Cashier '.$c['name'] => $c['total']])->all());
        }

        return response()->json(['from' => $from, 'to' => $to] + $data);
    }

    public function monthly(Request $request)
    {
        $request->validate(['year' => ['nullable', 'integer', 'between:2000,2100'], 'month' => ['nullable', 'integer', 'between:1,12']]);
        $year = (int) ($request->query('year') ?: today()->year);
        $month = (int) ($request->query('month') ?: today()->month);
        $data = $this->reports->monthly($year, $month);
        if ($this->wantsFile($request)) {
            $rows = $request->query('view') === 'year' ? $data['months'] : $data['days'];

            return ListsRecords::exportRows($rows, $request->query('view') === 'year' ? "yearly-sales-{$year}" : sprintf('monthly-sales-%d-%02d', $year, $month), [
                ($request->query('view') === 'year' ? 'Month' : 'Date') => fn ($r) => $r['month'] ?? $r['date'],
                'Bills' => fn ($r) => $r['bills'], 'Sales' => fn ($r) => $r['total'], 'Returns' => fn ($r) => $r['returns'], 'Net' => fn ($r) => $r['net'],
            ], $request->query('view') === 'year' ? "Sales by month, {$year}" : 'Sales by day, '.Carbon::create($year, $month)->format('F Y'),
                $request->query('view') === 'year' ? ['Year total' => $data['year_net']] : ['Month total' => $data['month_net'], 'Average per selling day' => $data['average_per_day']]);
        }

        return response()->json(['year' => $year, 'month' => $month] + $data);
    }

    /** RPT-03 best selling (by quantity) and RPT-04 top products (by revenue or profit). */
    public function products(Request $request)
    {
        [$from, $to] = $this->range($request);
        $request->validate(['by' => ['nullable', 'in:quantity,revenue,profit'], 'limit' => ['nullable', 'integer', 'between:5,500'], 'category_id' => ['nullable', 'integer']]);
        $by = $request->query('by', 'quantity');
        $canProfit = $request->user()->can('reports.view_profit');
        if ($by === 'profit' && ! $canProfit) {
            abort(403, 'You are not allowed to see profit.');
        }
        $data = $this->reports->productRanking($from, $to, $by, (int) $request->query('limit', 20), $request->query('category_id') ? (int) $request->query('category_id') : null);
        if (! $canProfit) {
            $data['products'] = $data['products']->map(fn ($p) => array_merge($p, ['cost' => null, 'profit' => null, 'margin_percent' => null]));
            $data['categories'] = $data['categories']->map(fn ($c) => array_merge($c, ['profit' => null]));
        }
        if ($this->wantsFile($request)) {
            $columns = [
                'Rank' => fn ($r) => $r['rank'], 'Product' => fn ($r) => $r['name'], 'SKU' => fn ($r) => $r['sku'], 'Category' => fn ($r) => $r['category'],
                'Quantity sold' => fn ($r) => $r['quantity'], 'Revenue' => fn ($r) => $r['revenue'],
            ];
            if ($canProfit) {
                $columns += ['Cost' => fn ($r) => $r['cost'], 'Profit' => fn ($r) => $r['profit'], 'Margin %' => fn ($r) => $r['margin_percent']];
            }
            $rows = $data['products']->values()->map(fn ($p, $i) => $p + ['rank' => $i + 1]);
            $label = ['quantity' => 'Best selling products', 'revenue' => 'Top products by revenue', 'profit' => 'Top products by profit'][$by];

            return ListsRecords::exportRows($rows, str($label)->slug()."-{$from}-{$to}", $columns, $this->title($label, $from, $to));
        }

        return response()->json(['from' => $from, 'to' => $to, 'by' => $by] + $data);
    }

    public function profitLoss(Request $request)
    {
        abort_unless($request->user()->can('reports.view_profit'), 403, 'You are not allowed to see profit & loss.');
        [$from, $to] = $this->range($request);
        $d = $this->reports->profitAndLoss($from, $to);
        if ($this->wantsFile($request)) {
            $rows = [
                ['Sales (before discount, without VAT)', $d['gross_sales']],
                ['Less: discounts (incl. promo '.$d['promo_discounts'].')', '-'.$d['discounts']],
                ['Less: customer returns', '-'.$d['returns']],
                ['Rounding', $d['rounding']],
                ['Net sales', $d['net_sales']],
                ['Less: cost of goods sold', '-'.$d['cogs']],
                ['Gross profit', $d['gross_profit']],
            ];
            foreach ($d['expenses'] as $e) {
                $rows[] = ['Expense: '.$e['category'], '-'.$e['total']];
            }
            $rows[] = ['Total expenses', '-'.$d['expense_total']];
            foreach ($d['waste'] as $w) {
                $rows[] = ['Waste: '.ucfirst($w['reason']), '-'.$w['total']];
            }
            $rows[] = ['Total waste', '-'.$d['waste_total']];
            $rows[] = ['NET PROFIT', $d['net_profit']];
            $rows[] = ['VAT collected (payable, not income)', $d['vat_collected']];

            return ListsRecords::exportRows($rows, "profit-loss-{$from}-{$to}", ['Item' => fn ($r) => $r[0], 'Amount' => fn ($r) => $r[1]], $this->title('Profit & Loss', $from, $to));
        }

        return response()->json(['from' => $from, 'to' => $to] + $d);
    }

    public function purchases(Request $request)
    {
        [$from, $to] = $this->range($request);
        $data = $this->reports->purchases($from, $to, $request->query('supplier_id') ? (int) $request->query('supplier_id') : null);
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['by_supplier'], "purchase-report-{$from}-{$to}", [
                'Supplier' => fn ($r) => $r['name'], 'Purchases' => fn ($r) => $r['count'], 'Total' => fn ($r) => $r['total'],
                'Paid' => fn ($r) => $r['paid'], 'Returned' => fn ($r) => $r['returned'], 'Due' => fn ($r) => $r['due'],
            ], $this->title('Purchase report', $from, $to), ['Total' => $data['total'], 'Paid' => $data['paid'], 'Returned' => $data['returned'], 'Due' => $data['due']]);
        }

        return response()->json(['from' => $from, 'to' => $to] + $data);
    }

    public function suppliers(Request $request)
    {
        [$from, $to] = $this->range($request);
        $data = $this->reports->suppliers($from, $to, $request->query('search'));
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['rows'], "supplier-report-{$from}-{$to}", [
                'Supplier' => fn ($r) => $r['name'], 'Company' => fn ($r) => $r['company'], 'Phone' => fn ($r) => $r['phone'],
                'Balance before' => fn ($r) => $r['opening'], 'Bought' => fn ($r) => $r['purchases'], 'Paid' => fn ($r) => $r['payments'],
                'Returned' => fn ($r) => $r['returns'], 'Balance at end' => fn ($r) => $r['closing'], 'Due today' => fn ($r) => $r['current_due'],
            ], $this->title('Supplier report', $from, $to), ['Total bought' => $data['totals']['purchases'], 'Total paid' => $data['totals']['payments'], 'Total due today' => $data['totals']['current_due']]);
        }

        return response()->json(['from' => $from, 'to' => $to] + $data);
    }

    public function expenses(Request $request)
    {
        [$from, $to] = $this->range($request);
        $data = $this->reports->expenses($from, $to);
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['by_category'], "expense-report-{$from}-{$to}", [
                'Category' => fn ($r) => $r['category'], 'Entries' => fn ($r) => $r['count'], 'Total' => fn ($r) => $r['total'],
            ], $this->title('Expense report', $from, $to), ['Total' => $data['total']] + collect($data['by_month'])->mapWithKeys(fn ($m) => ['Month '.$m['month'] => $m['total']])->all());
        }

        return response()->json(['from' => $from, 'to' => $to] + $data);
    }

    public function customerDues(Request $request)
    {
        $data = $this->reports->customerDues($request->query('search'));
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['rows'], 'customer-due-report', [
                'Customer' => fn ($r) => $r['name'], 'Phone' => fn ($r) => $r['phone'], 'Due' => fn ($r) => $r['due'],
                'Due limit' => fn ($r) => Money::isZero($r['due_limit'], 2) ? 'No limit' : $r['due_limit'],
                'Oldest unpaid bill' => fn ($r) => $r['oldest_unpaid'], 'Last bought' => fn ($r) => $r['last_sale_at'], 'Last paid' => fn ($r) => $r['last_payment_at'],
            ], 'Customer due report ('.today()->toDateString().')', ['Total due' => $data['total']]);
        }

        return response()->json($data);
    }

    public function waste(Request $request)
    {
        [$from, $to] = $this->range($request);
        $data = $this->reports->waste($from, $to);
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['by_product'], "waste-summary-{$from}-{$to}", [
                'Product' => fn ($r) => $r['name'], 'Quantity' => fn ($r) => $r['quantity'], 'Loss' => fn ($r) => $r['total'],
            ], $this->title('Waste report', $from, $to), ['Total loss' => $data['total']] + collect($data['by_reason'])->mapWithKeys(fn ($r) => [ucfirst($r['reason']) => $r['total']])->all());
        }

        return response()->json(['from' => $from, 'to' => $to] + $data);
    }

    public function expiry(): JsonResponse
    {
        return response()->json($this->reports->expiry());
    }

    public function promos(Request $request)
    {
        [$from, $to] = $this->range($request);
        $data = $this->reports->promos($from, $to);
        if ($this->wantsFile($request)) {
            return ListsRecords::exportRows($data['rows'], "promo-report-{$from}-{$to}", [
                'Code' => fn ($r) => $r['code'], 'Description' => fn ($r) => $r['description'], 'Times used' => fn ($r) => $r['uses'],
                'Customers' => fn ($r) => $r['customers'], 'Discount given' => fn ($r) => $r['discount'], 'Sales on those bills' => fn ($r) => $r['sales'],
            ], $this->title('Promo code report', $from, $to), ['Total discount' => $data['totals']['discount'], 'Total sales' => $data['totals']['sales']]);
        }

        return response()->json(['from' => $from, 'to' => $to] + $data);
    }

    public function dashboard(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json($this->reports->dashboard(
            $user->can('reports.view') || $user->can('sales.export'),
            $user->can('reports.view_profit'),
        ));
    }
}
