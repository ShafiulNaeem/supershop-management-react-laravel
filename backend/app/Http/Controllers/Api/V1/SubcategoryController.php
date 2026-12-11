<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Subcategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SubcategoryController extends Controller
{
    use ListsRecords;

    private function list(Request $request)
    {
        return $this->applyList(Subcategory::query()->with('category:id,name')->withCount('products'), $request, [
            'search' => ['name', 'category.name'],
            'filters' => ['category_id' => 'exact', 'is_active' => 'bool'],
            'sorts' => ['name', 'created_at', 'products_count'],
            'default_sort' => 'name',
        ]);
    }

    public function index(Request $request)
    {
        if ($request->boolean('all')) {
            return ['data' => $this->list($request)->where('is_active', true)->get(['id', 'name', 'category_id'])];
        }

        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'subcategories', [
            'Name' => fn (Subcategory $s) => $s->name,
            'Category' => fn (Subcategory $s) => $s->category?->name,
            'Products' => fn (Subcategory $s) => $s->products_count,
            'Status' => fn (Subcategory $s) => $s->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $subcategory = Subcategory::create($this->validated($request));

        return response()->json(['message' => 'Subcategory added.', 'data' => $subcategory->load('category:id,name')], 201);
    }

    public function show(Subcategory $subcategory): Subcategory
    {
        return $subcategory->load('category:id,name');
    }

    public function update(Request $request, Subcategory $subcategory): JsonResponse
    {
        $subcategory->update($this->validated($request, $subcategory));

        return response()->json(['message' => 'Subcategory updated.', 'data' => $subcategory->load('category:id,name')]);
    }

    public function destroy(Subcategory $subcategory): JsonResponse
    {
        if ($subcategory->isInUse()) {
            return response()->json([
                'message' => 'This subcategory has products, so it cannot be deleted. Turn it off instead.',
            ], 422);
        }
        $subcategory->delete();

        return response()->json(['message' => 'Subcategory deleted.']);
    }

    private function validated(Request $request, ?Subcategory $subcategory = null): array
    {
        return $request->validate([
            'category_id' => ['required', Rule::exists('categories', 'id')],
            'name' => [
                'required', 'string', 'max:150',
                Rule::unique('subcategories')->where('category_id', $request->input('category_id'))->ignore($subcategory),
            ],
            'is_active' => ['boolean'],
        ], [
            'name.unique' => 'This category already has a subcategory with this name.',
        ]);
    }
}
