<?php

namespace App\Http\Controllers\Api\V1;

use App\Concerns\ListsRecords;
use App\Http\Controllers\Controller;
use App\Models\Product;
use App\Models\PromoCode;
use App\Services\PromoService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PromoCodeController extends Controller
{
    use ListsRecords;

    private function list(Request $request): Builder
    {
        return $this->applyList(PromoCode::query()
            ->withSum(['sales' => fn ($q) => $q->where('status', '!=', 'voided')], 'promo_discount'), $request, [
                'search' => ['code', 'description'],
                'filters' => [
                    'is_active' => 'bool',
                    'type' => 'exact',
                    'state' => fn (Builder $q, $v) => match ($v) {
                        'running' => $q->where('is_active', true)
                            ->where(fn ($w) => $w->whereNull('starts_at')->orWhere('starts_at', '<=', now()))
                            ->where(fn ($w) => $w->whereNull('ends_at')->orWhere('ends_at', '>=', now())),
                        'scheduled' => $q->where('starts_at', '>', now()),
                        'expired' => $q->where('ends_at', '<', now()),
                        default => $q,
                    },
                ],
                'sorts' => ['code', 'value', 'used_count', 'starts_at', 'ends_at', 'created_at'],
                'default_sort' => '-created_at',
            ]);
    }

    public function index(Request $request)
    {
        return $this->paginateList($this->list($request), $request);
    }

    public function export(Request $request)
    {
        return $this->exportCsv($this->list($request), 'promo-codes', [
            'Code' => fn (PromoCode $p) => $p->code,
            'Description' => fn (PromoCode $p) => $p->description,
            'Type' => fn (PromoCode $p) => $p->type === 'percent' ? 'Percent' : 'Fixed amount',
            'Value' => fn (PromoCode $p) => $p->value,
            'Max discount' => fn (PromoCode $p) => $p->max_discount,
            'Min bill' => fn (PromoCode $p) => $p->min_amount,
            'Applies to' => fn (PromoCode $p) => ucfirst($p->applies_to),
            'Starts' => fn (PromoCode $p) => $p->starts_at,
            'Ends' => fn (PromoCode $p) => $p->ends_at,
            'Usage limit' => fn (PromoCode $p) => $p->usage_limit,
            'Per customer' => fn (PromoCode $p) => $p->per_customer_limit,
            'Times used' => fn (PromoCode $p) => $p->used_count,
            'Total discount given' => fn (PromoCode $p) => $p->sales_sum_promo_discount ?? '0.00',
            'Status' => fn (PromoCode $p) => $p->is_active ? 'Active' : 'Inactive',
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $promo = PromoCode::create($this->validated($request));

        return response()->json(['message' => "Promo code {$promo->code} created.", 'data' => $promo], 201);
    }

    public function show(PromoCode $promoCode): JsonResponse
    {
        $data = $promoCode->toArray();
        $data['products'] = Product::whereIn('id', $promoCode->product_ids ?? [])->get(['id', 'name', 'sku']);

        return response()->json(['data' => $data]);
    }

    public function update(Request $request, PromoCode $promoCode): JsonResponse
    {
        $promoCode->update($this->validated($request, $promoCode));

        return response()->json(['message' => 'Promo code updated.', 'data' => $promoCode]);
    }

    public function destroy(PromoCode $promoCode): JsonResponse
    {
        if ($promoCode->isInUse()) {
            return response()->json(['message' => 'This promo code was used on bills, so it cannot be deleted. Turn it off instead.'], 422);
        }
        $promoCode->delete();

        return response()->json(['message' => 'Promo code deleted.']);
    }

    /** PRM-04: POS asks whether a code works for the current cart. */
    public function check(Request $request, PromoService $promos): JsonResponse
    {
        $data = $request->validate([
            'code' => ['required', 'string', 'max:40'],
            'customer_id' => ['nullable', 'integer'],
            'bill_amount' => ['required', 'numeric', 'min:0'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.product_id' => ['required', 'integer'],
            'lines.*.amount' => ['required', 'numeric'],
        ]);
        $categories = Product::whereIn('id', array_column($data['lines'], 'product_id'))->pluck('category_id', 'id');
        $lines = array_map(fn ($l) => [
            'product_id' => (int) $l['product_id'], 'category_id' => $categories[$l['product_id']] ?? null, 'amount' => (string) $l['amount'],
        ], $data['lines']);
        $result = $promos->evaluate($data['code'], $lines, (string) $data['bill_amount'], $data['customer_id'] ?? null);

        return response()->json([
            'message' => "Promo {$result['promo']->code} applied: {$result['discount']} off.",
            'code' => $result['promo']->code,
            'discount' => $result['discount'],
            'description' => $result['promo']->description,
        ]);
    }

    private function validated(Request $request, ?PromoCode $promo = null): array
    {
        $request->merge(['code' => mb_strtoupper(trim((string) $request->input('code')))]);
        $data = $request->validate([
            'code' => ['required', 'string', 'max:40', 'regex:/^[A-Z0-9\-_]+$/', Rule::unique('promo_codes')->ignore($promo)],
            'description' => ['nullable', 'string', 'max:255'],
            'type' => ['required', Rule::in(['percent', 'fixed'])],
            'value' => ['required', 'numeric', 'gt:0', $request->input('type') === 'percent' ? 'max:100' : 'max:9999999999'],
            'max_discount' => ['nullable', 'numeric', 'gt:0'],
            'min_amount' => ['nullable', 'numeric', 'min:0'],
            'applies_to' => ['required', Rule::in(['all', 'category', 'product'])],
            'category_ids' => ['required_if:applies_to,category', 'nullable', 'array'],
            'category_ids.*' => ['integer', Rule::exists('categories', 'id')],
            'product_ids' => ['required_if:applies_to,product', 'nullable', 'array'],
            'product_ids.*' => ['integer', Rule::exists('products', 'id')],
            'starts_at' => ['nullable', 'date'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'usage_limit' => ['nullable', 'integer', 'min:1'],
            'per_customer_limit' => ['nullable', 'integer', 'min:1'],
            'is_active' => ['boolean'],
        ], [
            'code.regex' => 'Use only letters, numbers, - and _ (no spaces).',
            'code.unique' => 'This code already exists.',
            'value.max' => 'A percent discount cannot be more than 100.',
            'ends_at.after' => 'The end must be after the start.',
            'category_ids.required_if' => 'Choose at least one category.',
            'product_ids.required_if' => 'Choose at least one product.',
        ]);
        $data['min_amount'] = $data['min_amount'] ?? 0;
        if ($data['applies_to'] !== 'category') {
            $data['category_ids'] = null;
        }
        if ($data['applies_to'] !== 'product') {
            $data['product_ids'] = null;
        }

        return $data;
    }
}
