<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Expense;
use App\Support\Money;
use App\Support\Numbering;
use App\Support\PaymentMethods;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

/** EXP-02/03 */
class ExpenseController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(Expense::query()->with(['category:id,name', 'creator:id,name']), $request, [
            'search' => ['reference_no', 'paid_to', 'note', 'category.name'],
            'filters' => [
                'expense_category_id' => 'exact',
                'payment_method' => 'exact',
                'from' => fn (Builder $q, $v) => $q->whereDate('expense_date', '>=', $v),
                'to' => fn (Builder $q, $v) => $q->whereDate('expense_date', '<=', $v),
            ],
            'sorts' => ['expense_date', 'amount', 'created_at'],
            'default_sort' => '-expense_date',
        ]);
    }

    public function index(Request $request)
    {
        $query = $this->list($request)->orderByDesc('expenses.id');
        $summary = $this->listSummary($query, 'count(*) as count, coalesce(sum(amount),0) as total');
        $page = $this->paginateList($query, $request);
        $page->getCollection()->transform(fn (Expense $e) => $e->toArray() + ['attachment_url' => $e->attachment ? Storage::disk('public')->url($e->attachment) : null]);

        return response()->json($page->toArray() + ['summary' => $summary]);
    }

    public function export(Request $request)
    {
        $query = $this->list($request);
        $total = $this->listSummary($query, 'coalesce(sum(amount),0) as total')['total'];

        return ListsRecords::exportRows($query->lazy(500), 'expenses', [
            'Reference' => fn (Expense $e) => $e->reference_no,
            'Date' => fn (Expense $e) => $e->expense_date->toDateString(),
            'Category' => fn (Expense $e) => $e->category?->name,
            'Paid to' => fn (Expense $e) => $e->paid_to,
            'Amount' => fn (Expense $e) => $e->amount,
            'Paid by' => fn (Expense $e) => PaymentMethods::label($e->payment_method),
            'Note' => fn (Expense $e) => $e->note,
            'Entered by' => fn (Expense $e) => $e->creator?->name,
        ], 'Expense report', ['Total' => Money::r($total)]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $this->validated($request);
        $data['reference_no'] = Numbering::next('EXP');
        $data['created_by'] = $request->user()->id;
        $expense = Expense::create($data);

        return response()->json(['message' => 'Expense saved.', 'data' => $expense], 201);
    }

    public function show(Expense $expense): JsonResponse
    {
        $expense->load(['category:id,name', 'creator:id,name']);

        return response()->json(['data' => $expense->toArray() + ['attachment_url' => $expense->attachment ? Storage::disk('public')->url($expense->attachment) : null]]);
    }

    public function update(Request $request, Expense $expense): JsonResponse
    {
        $data = $this->validated($request, $expense);
        $expense->update($data);

        return response()->json(['message' => 'Expense updated.', 'data' => $expense]);
    }

    public function destroy(Expense $expense): JsonResponse
    {
        if ($expense->attachment) {
            Storage::disk('public')->delete($expense->attachment);
        }
        $expense->delete();

        return response()->json(['message' => 'Expense deleted.']);
    }

    private function validated(Request $request, ?Expense $expense = null): array
    {
        $data = $request->validate([
            'expense_category_id' => ['required', 'integer', Rule::exists('expense_categories', 'id')],
            'expense_date' => ['required', 'date', 'before_or_equal:today'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:9999999999'],
            'payment_method' => PaymentMethods::rule(),
            'paid_to' => ['nullable', 'string', 'max:150'],
            'note' => ['nullable', 'string', 'max:1000'],
            'attachment' => ['nullable', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:4096'],
            'remove_attachment' => ['boolean'],
        ], [
            'expense_category_id.required' => 'Choose what the money was spent on.',
            'attachment.max' => 'The receipt must be 4 MB or smaller.',
            'attachment.mimes' => 'Upload a photo (JPG/PNG) or a PDF.',
        ]);
        $remove = (bool) ($data['remove_attachment'] ?? false);
        unset($data['attachment'], $data['remove_attachment']);
        if ($request->hasFile('attachment') || $remove) {
            if ($expense?->attachment) {
                Storage::disk('public')->delete($expense->attachment);
            }
            $data['attachment'] = $request->hasFile('attachment') ? $request->file('attachment')->store('expenses', 'public') : null;
        }

        return $data;
    }
}
