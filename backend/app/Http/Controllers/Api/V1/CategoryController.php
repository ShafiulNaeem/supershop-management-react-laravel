<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Category;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class CategoryController extends Controller
{
    use ListsRecords;

    private function list(Request $request)
    {
        return $this->applyList(Category::query()->withCount(['products', 'subcategories']), $request, [
            'search' => ['name'],
            'filters' => ['is_active' => 'bool'],
            'sorts' => ['name', 'created_at', 'products_count'],
            'default_sort' => 'name',
        ]);
    }

    public function index(Request $request)
    {
        if ($request->boolean('all')) {
            return ['data' => $this->list($request)->where('is_active', true)->get(['id', 'name'])];
        }

        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'categories', [
            'Name' => fn (Category $c) => $c->name,
            'Subcategories' => fn (Category $c) => $c->subcategories_count,
            'Products' => fn (Category $c) => $c->products_count,
            'Status' => fn (Category $c) => $c->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $category = Category::create($this->withImage($request, $this->validated($request)));

        return response()->json(['message' => 'Category added.', 'data' => $category], 201);
    }

    public function show(Category $category): Category
    {
        return $category->loadCount(['products', 'subcategories']);
    }

    public function update(Request $request, Category $category): JsonResponse
    {
        $category->update($this->withImage($request, $this->validated($request, $category), $category));

        return response()->json(['message' => 'Category updated.', 'data' => $category]);
    }

    public function destroy(Category $category): JsonResponse
    {
        if ($category->isInUse()) {
            return response()->json([
                'message' => 'This category has products or subcategories, so it cannot be deleted. Turn it off instead.',
            ], 422);
        }
        if ($category->image) {
            Storage::disk('public')->delete($category->image);
        }
        $category->delete();

        return response()->json(['message' => 'Category deleted.']);
    }

    private function validated(Request $request, ?Category $category = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:150', Rule::unique('categories')->ignore($category)],
            'is_active' => ['boolean'],
            'image' => ['nullable', 'image', 'max:2048'],
            'remove_image' => ['boolean'],
        ], ['image.max' => 'The picture must be 2 MB or smaller.']);
    }

    /** Store a new picture (replacing the old one) or remove it. */
    private function withImage(Request $request, array $data, ?Category $category = null): array
    {
        unset($data['image'], $data['remove_image']);
        if ($request->hasFile('image') || $request->boolean('remove_image')) {
            if ($category?->image) {
                Storage::disk('public')->delete($category->image);
            }
            $data['image'] = $request->hasFile('image') ? $request->file('image')->store('categories', 'public') : null;
        }

        return $data;
    }
}
