<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Supplier;
use App\Services\LedgerService;
use App\Support\Money;
use App\Support\PaymentMethods;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class SupplierController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(Supplier::query()->withCount('purchases')->withSum('purchases', 'total')->withSum('payments', 'amount'), $request, [
            'search' => ['name', 'company', 'phone', 'email'],
            'filters' => [
                'is_active' => 'bool',
                'has_due' => fn (Builder $q, $v) => filter_var($v, FILTER_VALIDATE_BOOLEAN) ? $q->where('balance', '>', 0) : $q->where('balance', '<=', 0),
            ],
            'sorts' => ['name', 'company', 'balance', 'created_at', 'purchases_count'],
            'default_sort' => 'name',
        ]);
    }

    public function index(Request $request)
    {
        if ($request->boolean('all')) {
            return ['data' => Supplier::where('is_active', true)->orderBy('name')->get(['id', 'name', 'company', 'phone', 'balance'])];
        }

        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'suppliers', [
            'Name' => fn (Supplier $s) => $s->name,
            'Company' => fn (Supplier $s) => $s->company,
            'Phone' => fn (Supplier $s) => $s->phone,
            'Email' => fn (Supplier $s) => $s->email,
            'Address' => fn (Supplier $s) => $s->address,
            'Purchases' => fn (Supplier $s) => $s->purchases_count,
            'Total bought' => fn (Supplier $s) => Money::r($s->purchases_sum_total),
            'Total paid' => fn (Supplier $s) => Money::r($s->payments_sum_amount),
            'Opening balance' => fn (Supplier $s) => $s->opening_balance,
            'Due (we owe)' => fn (Supplier $s) => $s->balance,
            'Status' => fn (Supplier $s) => $s->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['balance'] = $data['opening_balance'] ?? 0;
        $supplier = Supplier::create($data);

        return response()->json(['message' => 'Supplier added.', 'data' => $supplier], 201);
    }

    public function show(Supplier $supplier): JsonResponse
    {
        $supplier->loadCount('purchases')->loadSum('purchases', 'total')->loadSum('payments', 'amount')->loadSum('returns', 'total');

        return response()->json(['data' => $supplier]);
    }

    public function update(Request $request, Supplier $supplier): JsonResponse
    {
        $data = $this->validated($request);
        DB::transaction(function () use ($supplier, $data) {
            // Changing the opening balance moves the current balance by the same amount.
            if (array_key_exists('opening_balance', $data)) {
                $supplier->balance = Money::add($supplier->balance, Money::sub($data['opening_balance'] ?? 0, $supplier->opening_balance));
            }
            $supplier->fill($data)->save();
        });

        return response()->json(['message' => 'Supplier updated.', 'data' => $supplier]);
    }

    public function destroy(Supplier $supplier): JsonResponse
    {
        if ($supplier->isInUse()) {
            return response()->json(['message' => 'This supplier has purchases or payments, so it cannot be deleted. Turn it off instead.'], 422);
        }
        $supplier->delete();

        return response()->json(['message' => 'Supplier deleted.']);
    }

    /** SUP-02 / RPT-07: every purchase, payment and return with a running balance. */
    public function ledger(Request $request, Supplier $supplier, LedgerService $ledger)
    {
        $rows = $ledger->supplierStatement($supplier, $request->query('from'), $request->query('to'));
        if ($request->query('format')) {
            return ListsRecords::exportRows($rows, 'supplier-ledger-'.str($supplier->name)->slug(), [
                'Date' => fn ($r) => $r['date'], 'Type' => fn ($r) => $r['type'], 'Reference' => fn ($r) => $r['reference'],
                'Details' => fn ($r) => $r['description'], 'Bought' => fn ($r) => $r['debit'], 'Paid / returned' => fn ($r) => $r['credit'],
                'Balance' => fn ($r) => $r['balance'],
            ], "Supplier ledger: {$supplier->name}", ['Current due' => (string) $supplier->balance]);
        }

        return response()->json(['data' => $rows, 'balance' => $supplier->balance]);
    }

    /** PAY-06: pay a supplier, against one purchase or spread over the oldest unpaid ones. */
    public function pay(Request $request, Supplier $supplier, LedgerService $ledger): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:9999999999'],
            'payment_date' => ['required', 'date', 'before_or_equal:today'],
            'method' => PaymentMethods::rule(),
            'transaction_ref' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:1000'],
            'purchase_id' => ['nullable', 'integer', Rule::exists('purchases', 'id')->where('supplier_id', $supplier->id)],
        ], ['amount.gt' => 'Enter how much you paid.']);

        $payment = DB::transaction(fn () => $ledger->paySupplier($supplier, $data));

        return response()->json(['message' => 'Payment saved. '.$supplier->name.' due is now '.$supplier->fresh()->balance.'.', 'data' => $payment], 201);
    }

    /** Payments list for the supplier detail page. */
    public function payments(Request $request, Supplier $supplier)
    {
        return $supplier->payments()->with('purchase:id,reference_no', 'creator:id,name')->latest('payment_date')->latest('id')->paginate(25);
    }

    private function validated(Request $request): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:150'],
            'company' => ['nullable', 'string', 'max:150'],
            'phone' => ['nullable', 'string', 'max:30'],
            'email' => ['nullable', 'email', 'max:150'],
            'address' => ['nullable', 'string', 'max:500'],
            'opening_balance' => ['nullable', 'numeric', 'min:-9999999999', 'max:9999999999'],
            'note' => ['nullable', 'string', 'max:2000'],
            'is_active' => ['boolean'],
        ]);
        $data['opening_balance'] = $data['opening_balance'] ?? 0;

        return $data;
    }
}
