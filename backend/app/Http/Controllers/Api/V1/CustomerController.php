<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Shift;
use App\Services\LedgerService;
use App\Support\Money;
use App\Support\PaymentMethods;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class CustomerController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(Customer::query()->withCount(['sales' => fn ($q) => $q->where('status', '!=', 'voided')])
            ->withSum(['sales' => fn ($q) => $q->where('status', '!=', 'voided')], 'total'), $request, [
                'search' => ['name', 'phone', 'email'],
                'filters' => [
                    'is_active' => 'bool',
                    'has_due' => fn (Builder $q, $v) => filter_var($v, FILTER_VALIDATE_BOOLEAN) ? $q->where('due', '>', 0) : $q->where('due', '<=', 0),
                ],
                'sorts' => ['name', 'phone', 'due', 'created_at', 'sales_count'],
                'default_sort' => 'name',
            ]);
    }

    public function index(Request $request)
    {
        // POS-07: quick lookup by name or phone at the counter.
        if ($request->boolean('all')) {
            $term = trim((string) $request->query('search', ''));

            return ['data' => Customer::where('is_active', true)
                ->when($term !== '', fn ($q) => $q->where(fn ($w) => $w->where('name', 'like', "%{$term}%")->orWhere('phone', 'like', "%{$term}%")))
                ->orderBy('name')->limit(20)->get(['id', 'name', 'phone', 'due', 'due_limit'])];
        }

        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'customers', [
            'Name' => fn (Customer $c) => $c->name,
            'Phone' => fn (Customer $c) => $c->phone,
            'Email' => fn (Customer $c) => $c->email,
            'Address' => fn (Customer $c) => $c->address,
            'Bills' => fn (Customer $c) => $c->sales_count,
            'Total bought' => fn (Customer $c) => Money::r($c->sales_sum_total),
            'Due' => fn (Customer $c) => $c->due,
            'Due limit' => fn (Customer $c) => $c->due_limit,
            'Status' => fn (Customer $c) => $c->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['due'] = $data['opening_due'];
        $customer = Customer::create($data);

        return response()->json(['message' => 'Customer added.', 'data' => $customer], 201);
    }

    public function show(Customer $customer): JsonResponse
    {
        $customer->loadCount(['sales' => fn ($q) => $q->where('status', '!=', 'voided')])
            ->loadSum(['sales' => fn ($q) => $q->where('status', '!=', 'voided')], 'total')
            ->loadSum('payments', 'amount');

        return response()->json(['data' => $customer]);
    }

    public function update(Request $request, Customer $customer): JsonResponse
    {
        $data = $this->validated($request, $customer);
        DB::transaction(function () use ($customer, $data) {
            $customer->due = Money::add($customer->due, Money::sub($data['opening_due'], $customer->opening_due));
            $customer->fill($data)->save();
        });

        return response()->json(['message' => 'Customer updated.', 'data' => $customer]);
    }

    public function destroy(Customer $customer): JsonResponse
    {
        if ($customer->isInUse()) {
            return response()->json(['message' => 'This customer has bills or payments, so it cannot be deleted. Turn it off instead.'], 422);
        }
        $customer->delete();

        return response()->json(['message' => 'Customer deleted.']);
    }

    public function ledger(Request $request, Customer $customer, LedgerService $ledger)
    {
        $rows = $ledger->customerStatement($customer, $request->query('from'), $request->query('to'));
        if ($request->query('format')) {
            return ListsRecords::exportRows($rows, 'customer-ledger-'.str($customer->name)->slug(), [
                'Date' => fn ($r) => $r['date'], 'Type' => fn ($r) => $r['type'], 'Reference' => fn ($r) => $r['reference'],
                'Details' => fn ($r) => $r['description'], 'Bought / refunded' => fn ($r) => $r['debit'], 'Paid / returned' => fn ($r) => $r['credit'],
                'Due' => fn ($r) => $r['balance'],
            ], "Customer statement: {$customer->name}", ['Current due' => (string) $customer->due]);
        }

        return response()->json(['data' => $rows, 'due' => $customer->due]);
    }

    /** PAY-05: collect money a customer owes. */
    public function collect(Request $request, Customer $customer, LedgerService $ledger): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:9999999999'],
            'payment_date' => ['required', 'date', 'before_or_equal:today'],
            'method' => PaymentMethods::rule(),
            'transaction_ref' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:1000'],
        ]);
        if (Money::cmp($data['amount'], $customer->due, 2) > 0) {
            return response()->json([
                'message' => "{$customer->name} owes only {$customer->due}.",
                'errors' => ['amount' => ["{$customer->name} owes only {$customer->due}."]],
            ], 422);
        }
        $data['shift_id'] = Shift::where('user_id', $request->user()->id)->whereNull('closed_at')->value('id');

        $payment = DB::transaction(fn () => $ledger->collectFromCustomer($customer, $data));

        return response()->json(['message' => 'Payment received. '.$customer->name.' now owes '.$customer->fresh()->due.'.', 'data' => $payment], 201);
    }

    public function payments(Customer $customer)
    {
        return $customer->payments()->with('creator:id,name')->latest('payment_date')->latest('id')->paginate(25);
    }

    private function validated(Request $request, ?Customer $customer = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30', Rule::unique('customers')->ignore($customer)],
            'email' => ['nullable', 'email', 'max:150'],
            'address' => ['nullable', 'string', 'max:500'],
            'opening_due' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'due_limit' => ['nullable', 'numeric', 'min:0', 'max:9999999999'],
            'note' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['boolean'],
        ], ['phone.unique' => 'Another customer already has this phone number.']);
        $data['opening_due'] = $data['opening_due'] ?? 0;
        $data['due_limit'] = $data['due_limit'] ?? 0;

        return $data;
    }
}
