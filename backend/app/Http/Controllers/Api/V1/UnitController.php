<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Unit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class UnitController extends Controller
{
    use ListsRecords;

    private function list(Request $request)
    {
        return $this->applyList(Unit::query()->with('baseUnit:id,name,short_name')->withCount('products'), $request, [
            'search' => ['name', 'short_name'],
            'filters' => ['is_active' => 'bool'],
            'sorts' => ['name', 'short_name', 'created_at'],
            'default_sort' => 'name',
        ]);
    }

    public function index(Request $request)
    {
        if ($request->boolean('all')) {
            return ['data' => $this->list($request)->where('is_active', true)->get()];
        }

        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'units', [
            'Name' => fn (Unit $u) => $u->name,
            'Short name' => fn (Unit $u) => $u->short_name,
            'Decimal quantity' => fn (Unit $u) => $u->allow_decimal ? 'Yes' : 'No',
            'Base unit' => fn (Unit $u) => $u->baseUnit?->short_name,
            'Conversion' => fn (Unit $u) => $u->base_unit_id ? $u->conversion_factor : '',
            'Products' => fn (Unit $u) => $u->products_count,
            'Status' => fn (Unit $u) => $u->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $unit = Unit::create($this->validated($request));

        return response()->json(['message' => 'Unit added.', 'data' => $unit], 201);
    }

    public function show(Unit $unit): Unit
    {
        return $unit->load('baseUnit');
    }

    public function update(Request $request, Unit $unit): JsonResponse
    {
        $unit->update($this->validated($request, $unit));

        return response()->json(['message' => 'Unit updated.', 'data' => $unit]);
    }

    public function destroy(Unit $unit): JsonResponse
    {
        if ($unit->isInUse()) {
            return response()->json([
                'message' => 'This unit is used by products, so it cannot be deleted. Turn it off instead.',
            ], 422);
        }
        $unit->delete();

        return response()->json(['message' => 'Unit deleted.']);
    }

    private function validated(Request $request, ?Unit $unit = null): array
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:100', Rule::unique('units')->ignore($unit)],
            'short_name' => ['required', 'string', 'max:20', Rule::unique('units')->ignore($unit)],
            'allow_decimal' => ['boolean'],
            'base_unit_id' => [
                'nullable',
                Rule::exists('units', 'id'),
                Rule::notIn(array_filter([$unit?->id])),
            ],
            'conversion_factor' => ['required_with:base_unit_id', 'nullable', 'numeric', 'gt:0', 'max:99999999'],
            'is_active' => ['boolean'],
        ], [
            'base_unit_id.not_in' => 'A unit cannot be based on itself.',
            'conversion_factor.required_with' => 'Tell how many base units make one of this unit.',
        ]);

        if (empty($data['base_unit_id'])) {
            $data['base_unit_id'] = null;
            $data['conversion_factor'] = 1;
        }

        return $data;
    }
}
