<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\ExpenseCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/** EXP-01: rent, electricity, salary, transport… the shop can add its own. */
class ExpenseCategoryController extends Controller
{
    use ListsRecords;

    private function list(Request $request)
    {
        return $this->applyList(ExpenseCategory::query()->withCount('expenses')->withSum('expenses', 'amount'), $request, [
            'search' => ['name', 'description'],
            'filters' => ['is_active' => 'bool'],
            'sorts' => ['name', 'created_at', 'expenses_count'],
            'default_sort' => 'name',
        ]);
    }

    public function index(Request $request)
    {
        if ($request->boolean('all')) {
            return ['data' => ExpenseCategory::where('is_active', true)->orderBy('name')->get(['id', 'name'])];
        }

        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'expense-categories', [
            'Name' => fn ($c) => $c->name,
            'Description' => fn ($c) => $c->description,
            'Entries' => fn ($c) => $c->expenses_count,
            'Total spent' => fn ($c) => $c->expenses_sum_amount ?? '0.00',
            'Status' => fn ($c) => $c->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $category = ExpenseCategory::create($this->validated($request));

        return response()->json(['message' => 'Expense category added.', 'data' => $category], 201);
    }

    public function show(ExpenseCategory $expenseCategory): ExpenseCategory
    {
        return $expenseCategory;
    }

    public function update(Request $request, ExpenseCategory $expenseCategory): JsonResponse
    {
        $expenseCategory->update($this->validated($request, $expenseCategory));

        return response()->json(['message' => 'Expense category updated.', 'data' => $expenseCategory]);
    }

    public function destroy(ExpenseCategory $expenseCategory): JsonResponse
    {
        if ($expenseCategory->isInUse()) {
            return response()->json(['message' => 'This category has expenses, so it cannot be deleted. Turn it off instead.'], 422);
        }
        $expenseCategory->delete();

        return response()->json(['message' => 'Expense category deleted.']);
    }

    private function validated(Request $request, ?ExpenseCategory $category = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:100', Rule::unique('expense_categories')->ignore($category)],
            'description' => ['nullable', 'string', 'max:255'],
            'is_active' => ['boolean'],
        ], ['name.unique' => 'This category already exists.']);
    }
}
