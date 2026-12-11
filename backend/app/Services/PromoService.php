<?php

namespace App\Services;

use App\Models\PromoCode;
use App\Models\Sale;
use App\Support\Money;
use Illuminate\Validation\ValidationException;

/** PRM-04: check a promo code against a cart and work out its discount. */
class PromoService
{
    /**
     * @param  list<array{product_id: int, category_id: ?int, amount: string}>  $lines  each line after its own discount
     * @param  string  $billAmount  bill after line and bill discounts, before VAT
     * @return array{promo: PromoCode, discount: string}
     */
    public function evaluate(string $code, array $lines, string $billAmount, ?int $customerId): array
    {
        $promo = PromoCode::whereRaw('upper(code) = ?', [mb_strtoupper(trim($code))])->first();
        $fail = fn (string $why) => throw ValidationException::withMessages(['promo_code' => [$why]]);

        if (! $promo) {
            $fail('This promo code does not exist. Check the spelling.');
        }
        if (! $promo->is_active) {
            $fail('This promo code is turned off.');
        }
        if ($promo->starts_at && $promo->starts_at->isFuture()) {
            $fail('This promo code starts on '.$promo->starts_at->format('d M Y, h:i A').'.');
        }
        if ($promo->ends_at && $promo->ends_at->isPast()) {
            $fail('This promo code expired on '.$promo->ends_at->format('d M Y, h:i A').'.');
        }
        if ($promo->usage_limit !== null && $promo->used_count >= $promo->usage_limit) {
            $fail('This promo code has been used the maximum number of times.');
        }
        if ($promo->per_customer_limit !== null) {
            if (! $customerId) {
                $fail('This promo code is limited per customer. Choose the customer first.');
            }
            $used = Sale::where('promo_code_id', $promo->id)->where('customer_id', $customerId)->where('status', '!=', 'voided')->count();
            if ($used >= $promo->per_customer_limit) {
                $fail('This customer has already used this promo code '.$used.' time(s).');
            }
        }

        // PRM-03: whole bill, or only lines from chosen categories / products.
        $base = match ($promo->applies_to) {
            'category' => $this->sumLines($lines, fn ($l) => in_array($l['category_id'], $promo->category_ids ?? [], false)),
            'product' => $this->sumLines($lines, fn ($l) => in_array($l['product_id'], $promo->product_ids ?? [], false)),
            default => $billAmount,
        };
        if ($promo->applies_to !== 'all') {
            // The bill discount is shared over lines, so scale the eligible part down by the same ratio.
            $linesTotal = $this->sumLines($lines, fn () => true);
            if (Money::cmp($linesTotal, '0', 2) > 0) {
                $base = Money::div(bcmul($base, $billAmount, 8), $linesTotal);
            }
            if (Money::isZero($base, 2)) {
                $fail('None of the items in this bill are part of this promo.');
            }
        }
        if (Money::cmp($billAmount, $promo->min_amount, 2) < 0) {
            $fail('This promo needs a bill of at least '.$promo->min_amount.'.');
        }

        $discount = $promo->type === 'percent'
            ? Money::div(bcmul($base, (string) $promo->value, 6), '100')
            : Money::min((string) $promo->value, $base);
        if ($promo->max_discount !== null && Money::cmp($discount, $promo->max_discount, 2) > 0) {
            $discount = Money::r($promo->max_discount);
        }

        return ['promo' => $promo, 'discount' => Money::min($discount, $billAmount)];
    }

    private function sumLines(array $lines, callable $filter): string
    {
        $sum = '0';
        foreach ($lines as $l) {
            if ($filter($l)) {
                $sum = Money::add($sum, $l['amount']);
            }
        }

        return $sum;
    }
}
