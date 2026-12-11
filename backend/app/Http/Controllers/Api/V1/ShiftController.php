<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\CustomerPayment;
use App\Models\Sale;
use App\Models\SalePayment;
use App\Models\SaleReturn;
use App\Models\Shift;
use App\Support\Money;
use App\Support\PaymentMethods;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** POS-12: opening cash at the start of the day, counted cash at the end. */
class ShiftController extends Controller
{
    use ListsRecords;

    public function current(Request $request): JsonResponse
    {
        $shift = Shift::where('user_id', $request->user()->id)->whereNull('closed_at')->latest('id')->first();

        return response()->json(['data' => $shift ? $this->summary($shift) : null]);
    }

    public function open(Request $request): JsonResponse
    {
        $data = $request->validate(['opening_cash' => ['required', 'numeric', 'min:0', 'max:9999999999'], 'note' => ['nullable', 'string', 'max:500']]);
        if (Shift::where('user_id', $request->user()->id)->whereNull('closed_at')->exists()) {
            return response()->json(['message' => 'Your shift is already open.'], 422);
        }
        $shift = Shift::create(['user_id' => $request->user()->id, 'opened_at' => now(), 'opening_cash' => $data['opening_cash'], 'note' => $data['note'] ?? null]);

        return response()->json(['message' => 'Shift started. Good luck today!', 'data' => $this->summary($shift)], 201);
    }

    public function close(Request $request): JsonResponse
    {
        $data = $request->validate(['counted_cash' => ['required', 'numeric', 'min:0', 'max:9999999999'], 'note' => ['nullable', 'string', 'max:500']]);
        $shift = Shift::where('user_id', $request->user()->id)->whereNull('closed_at')->latest('id')->first();
        if (! $shift) {
            return response()->json(['message' => 'You have no open shift.'], 422);
        }
        $summary = $this->summary($shift);
        $shift->update([
            'closed_at' => now(),
            'expected_cash' => $summary['expected_cash'],
            'counted_cash' => $data['counted_cash'],
            'difference' => Money::sub($data['counted_cash'], $summary['expected_cash']),
            'note' => trim(($shift->note ? $shift->note."\n" : '').($data['note'] ?? '')) ?: null,
        ]);
        $diff = (string) $shift->difference;
        $message = Money::isZero($diff, 2) ? 'Shift closed. Cash matches exactly.'
            : (Money::cmp($diff, '0', 2) > 0 ? "Shift closed. Cash is {$diff} more than expected." : 'Shift closed. Cash is '.ltrim($diff, '-').' short.');

        return response()->json(['message' => $message, 'data' => $this->summary($shift->fresh())]);
    }

    private function list(Request $request): Builder
    {
        return $this->applyList(Shift::query()->with('user:id,name'), $request, [
            'search' => ['user.name', 'note'],
            'filters' => [
                'user_id' => 'exact',
                'state' => fn (Builder $q, $v) => $v === 'open' ? $q->whereNull('closed_at') : $q->whereNotNull('closed_at'),
                'from' => fn (Builder $q, $v) => $q->whereDate('opened_at', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('opened_at', '<=', $v),
            ],
            'sorts' => ['opened_at', 'closed_at', 'difference'],
            'default_sort' => '-opened_at',
        ]);
    }

    public function index(Request $request)
    {
        $page = $this->paginateList($this->list($request), $request);
        $page->getCollection()->transform(fn (Shift $s) => $this->summary($s));

        return $page;
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'shifts', [
            'Cashier' => fn (Shift $s) => $s->user?->name,
            'Opened' => fn (Shift $s) => $s->opened_at,
            'Closed' => fn (Shift $s) => $s->closed_at,
            'Opening cash' => fn (Shift $s) => $s->opening_cash,
            'Bills' => fn (Shift $s) => $this->summary($s)['bills'],
            'Sales total' => fn (Shift $s) => $this->summary($s)['sales_total'],
            'Expected cash' => fn (Shift $s) => $s->expected_cash ?? $this->summary($s)['expected_cash'],
            'Counted cash' => fn (Shift $s) => $s->counted_cash,
            'Difference' => fn (Shift $s) => $s->difference,
            'Note' => fn (Shift $s) => $s->note,
        ], 'Cash register shifts');
    }

    public function show(Shift $shift, Request $request): JsonResponse
    {
        abort_unless($shift->user_id === $request->user()->id || $request->user()->can('shifts.view'), 403);

        return response()->json(['data' => $this->summary($shift)]);
    }

    /** Cash expected in the drawer: opening + cash sales + cash dues collected − cash refunds. */
    private function summary(Shift $shift): array
    {
        $saleIds = Sale::where('shift_id', $shift->id)->where('status', '!=', 'voided');
        $byMethod = SalePayment::whereIn('sale_id', (clone $saleIds)->select('id'))
            ->selectRaw('method, sum(amount) as amount')->groupBy('method')->pluck('amount', 'method');
        $collected = CustomerPayment::where('shift_id', $shift->id)->selectRaw('method, sum(amount) as amount')->groupBy('method')->pluck('amount', 'method');
        $refunds = SaleReturn::where('shift_id', $shift->id)->selectRaw('refund_method, sum(refund_amount) as amount')->whereNotNull('refund_method')->groupBy('refund_method')->pluck('amount', 'refund_method');

        $expected = Money::sub(Money::add($shift->opening_cash, $byMethod['cash'] ?? 0, $collected['cash'] ?? 0), $refunds['cash'] ?? 0);
        $methods = collect($byMethod->keys())->merge($collected->keys())->merge($refunds->keys())->unique()->values()
            ->map(fn ($m) => [
                'method' => $m,
                'label' => PaymentMethods::label($m),
                'sales' => Money::r($byMethod[$m] ?? 0),
                'due_collected' => Money::r($collected[$m] ?? 0),
                'refunds' => Money::r($refunds[$m] ?? 0),
            ]);

        return [
            'id' => $shift->id,
            'user' => $shift->user?->only(['id', 'name']) ?? null,
            'opened_at' => $shift->opened_at,
            'closed_at' => $shift->closed_at,
            'is_open' => $shift->closed_at === null,
            'opening_cash' => $shift->opening_cash,
            'bills' => (clone $saleIds)->count(),
            'sales_total' => Money::r((clone $saleIds)->sum('total')),
            'due_given' => Money::r((clone $saleIds)->sum('due')),
            'methods' => $methods,
            'expected_cash' => $shift->expected_cash ?? $expected,
            'counted_cash' => $shift->counted_cash,
            'difference' => $shift->difference,
            'note' => $shift->note,
        ];
    }
}
