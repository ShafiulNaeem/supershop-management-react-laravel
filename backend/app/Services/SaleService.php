<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\Product;
use App\Models\PromoCode;
use App\Models\Sale;
use App\Models\SaleItem;
use App\Models\SaleReturn;
use App\Models\Setting;
use App\Models\Shift;
use App\Support\Audit;
use App\Support\Money;
use App\Support\Numbering;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * POS checkout, return and void (POS-01..12, PAY-01..05, EXY-03/04, PRM-04/05).
 *
 * Bill maths, in order:
 *   line gross = qty × price;  line net = gross − line discount
 *   after bill discount and promo (spread over lines by value) → taxable per line
 *   VAT = taxable × VAT% (added on top);  total = Σ taxable + VAT, then rounded per settings
 */
class SaleService
{
    public function __construct(private StockService $stock, private PromoService $promos) {}

    /**
     * Work out every amount for a cart without saving (used by checkout and the POS preview).
     *
     * @param  array<string, mixed>  $data  validated checkout input
     * @return array<string, mixed>
     */
    public function calculate(array $data, bool $checkLimits = true): array
    {
        $products = Product::with('unit:id,allow_decimal,short_name')->whereIn('id', array_column($data['items'], 'product_id'))->get()->keyBy('id');
        $lines = [];
        $subtotal = '0';
        $itemDiscount = '0';
        foreach ($data['items'] as $i => $row) {
            $product = $products[$row['product_id']] ?? null;
            if (! $product || ! $product->is_active) {
                throw ValidationException::withMessages(["items.{$i}.product_id" => ['This product is not for sale (turned off or removed).']]);
            }
            $qty = Money::r($row['quantity'], 3);
            if (! $product->unit->allow_decimal && bccomp($qty, bcadd($qty, '0', 0), 3) !== 0) {
                throw ValidationException::withMessages(["items.{$i}.quantity" => ["{$product->name} is sold in whole numbers."]]);
            }
            $price = (string) $product->sale_price;
            $gross = Money::mul($qty, $price);
            $discount = $this->discountAmount($gross, $row['discount_type'] ?? 'amount', $row['discount_value'] ?? 0);
            $lines[] = [
                'product' => $product,
                'quantity' => $qty,
                'unit_price' => $price,
                'gross' => $gross,
                'discount' => $discount,
                'net' => Money::sub($gross, $discount),
                'vat_percent' => (string) $product->vat_percent,
            ];
            $subtotal = Money::add($subtotal, $gross);
            $itemDiscount = Money::add($itemDiscount, $discount);
        }

        $afterLines = Money::sub($subtotal, $itemDiscount);
        $billDiscount = $this->discountAmount($afterLines, $data['bill_discount_type'] ?? 'amount', $data['bill_discount_value'] ?? 0);

        // POS-05: cashier discount limit, promo codes not counted.
        if ($checkLimits && Money::cmp($subtotal, '0', 2) > 0) {
            $percent = Money::div(bcmul(Money::add($itemDiscount, $billDiscount), '100', 6), $subtotal);
            $limit = (string) Setting::get('pos', 'max_discount_percent', 10);
            if (Money::cmp($percent, $limit, 2) > 0 && ! auth()->user()?->can('sales.discount_over_limit')) {
                throw ValidationException::withMessages(['discount' => ["The discount ({$percent}%) is more than your limit of {$limit}%. Ask a manager."]]);
            }
        }

        $promo = null;
        $promoDiscount = '0.00';
        $afterBill = Money::sub($afterLines, $billDiscount);
        if (! empty($data['promo_code'])) {
            $result = $this->promos->evaluate($data['promo_code'], array_map(fn ($l) => [
                'product_id' => $l['product']->id, 'category_id' => $l['product']->category_id, 'amount' => $l['net'],
            ], $lines), $afterBill, $data['customer_id'] ?? null);
            $promo = $result['promo'];
            $promoDiscount = $result['discount'];
        }

        // Spread bill discount + promo over the lines by value; the last line takes the rounding.
        $toSpread = Money::add($billDiscount, $promoDiscount);
        $spread = '0';
        $vatTotal = '0';
        $lastIndex = count($lines) - 1;
        foreach ($lines as $i => &$line) {
            $share = $i === $lastIndex
                ? Money::sub($toSpread, $spread)
                : (Money::cmp($afterLines, '0', 2) > 0 ? Money::div(bcmul($toSpread, $line['net'], 8), $afterLines) : '0.00');
            $share = Money::min($share, $line['net']);
            $spread = Money::add($spread, $share);
            $line['bill_discount_share'] = $share;
            $line['taxable'] = Money::sub($line['net'], $share);
            $line['vat_amount'] = Money::div(bcmul($line['taxable'], $line['vat_percent'], 6), '100');
            $vatTotal = Money::add($vatTotal, $line['vat_amount']);
        }
        unset($line);

        $beforeRounding = Money::add(Money::sub($afterBill, $promoDiscount), $vatTotal);
        $total = Money::roundTotal($beforeRounding, (string) Setting::get('decimal', 'rounding', 'none'));

        return [
            'lines' => $lines,
            'subtotal' => $subtotal,
            'item_discount' => $itemDiscount,
            'bill_discount' => $billDiscount,
            'promo' => $promo,
            'promo_discount' => $promoDiscount,
            'vat_total' => $vatTotal,
            'rounding' => Money::sub($total, $beforeRounding),
            'total' => $total,
        ];
    }

    /** @param  array<string, mixed>  $data */
    public function checkout(array $data): Sale
    {
        return DB::transaction(function () use ($data) {
            $user = auth()->user();
            $shift = Shift::where('user_id', $user->id)->whereNull('closed_at')->latest('id')->first();
            if (! $shift && Setting::get('pos', 'require_shift', false)) {
                throw ValidationException::withMessages(['shift' => ['Open your cash register (start shift) before selling.']]);
            }

            $calc = $this->calculate($data);
            $total = $calc['total'];

            // PAY-02/03: split payment; change only from cash.
            $tendered = '0';
            $cashTendered = '0';
            foreach ($data['payments'] ?? [] as $p) {
                $tendered = Money::add($tendered, $p['amount']);
                if ($p['method'] === 'cash') {
                    $cashTendered = Money::add($cashTendered, $p['amount']);
                }
            }
            $change = Money::max('0.00', Money::sub($tendered, $total));
            if (Money::cmp($change, $cashTendered, 2) > 0) {
                throw ValidationException::withMessages(['payments' => ['Card and mobile payments cannot be more than the bill. Only cash can have change.']]);
            }
            $paid = Money::sub($tendered, $change);
            $due = Money::max('0.00', Money::sub($total, $paid));

            $customer = ! empty($data['customer_id']) ? Customer::lockForUpdate()->find($data['customer_id']) : null;
            if (Money::cmp($due, '0', 2) > 0) {
                // PAY-05: credit sale only for a known customer, and only if the shop allows it.
                if (! Setting::get('pos', 'allow_due_sale', true)) {
                    throw ValidationException::withMessages(['payments' => ['The full amount must be paid. Due sales are turned off.']]);
                }
                if (! $customer) {
                    throw ValidationException::withMessages(['payments' => ["{$due} is unpaid. Choose a customer to sell on due, or take full payment."]]);
                }
                if (Money::cmp($customer->due_limit, '0', 2) > 0 && Money::cmp(Money::add($customer->due, $due), $customer->due_limit, 2) > 0) {
                    throw ValidationException::withMessages(['payments' => ["{$customer->name} would owe more than their limit of {$customer->due_limit} (now owes {$customer->due})."]]);
                }
            }

            $sale = Sale::create([
                'invoice_no' => Numbering::next((string) Setting::get('invoice', 'prefix', 'INV')),
                'customer_id' => $customer?->id,
                'user_id' => $user->id,
                'shift_id' => $shift?->id,
                'sold_at' => now(),
                'subtotal' => $calc['subtotal'],
                'item_discount' => $calc['item_discount'],
                'bill_discount' => $calc['bill_discount'],
                'promo_code_id' => $calc['promo']?->id,
                'promo_code' => $calc['promo']?->code,
                'promo_discount' => $calc['promo_discount'],
                'vat_total' => $calc['vat_total'],
                'rounding' => $calc['rounding'],
                'total' => $total,
                'paid' => $paid,
                'tendered' => $tendered,
                'change' => $change,
                'due' => $due,
                'note' => $data['note'] ?? null,
            ]);

            $costTotal = '0';
            foreach ($calc['lines'] as $line) {
                $product = $line['product'];
                $item = $sale->items()->create([
                    'product_id' => $product->id,
                    'product_name' => $product->name,
                    'quantity' => $line['quantity'],
                    'unit_price' => $line['unit_price'],
                    'discount' => $line['discount'],
                    'bill_discount_share' => $line['bill_discount_share'],
                    'vat_percent' => $line['vat_percent'],
                    'vat_amount' => $line['vat_amount'],
                    'line_total' => $line['net'],
                ]);
                // EXY-03/04 + INV-06: FEFO, expired batches skipped, negative stock per settings.
                $taken = $this->stock->consume($product, $line['quantity'], 'sale', $sale, $sale->invoice_no);
                $lineCost = '0';
                foreach ($taken as $t) {
                    $item->batches()->create(['batch_id' => $t['batch_id'], 'quantity' => $t['quantity'], 'unit_cost' => $t['unit_cost']]);
                    $lineCost = bcadd($lineCost, bcmul($t['quantity'], $t['unit_cost'], 6), 6);
                }
                $item->update([
                    'cost_total' => Money::r($lineCost),
                    'cost_price' => Money::div($lineCost, $line['quantity'], 4),
                ]);
                $costTotal = Money::add($costTotal, Money::r($lineCost));
            }

            // Payments as kept: cash net of change, so totals per method are real money.
            $changeLeft = $change;
            foreach ($data['payments'] ?? [] as $p) {
                $amount = Money::r($p['amount']);
                if ($p['method'] === 'cash' && Money::cmp($changeLeft, '0', 2) > 0) {
                    $back = Money::min($amount, $changeLeft);
                    $amount = Money::sub($amount, $back);
                    $changeLeft = Money::sub($changeLeft, $back);
                }
                if (Money::cmp($amount, '0', 2) > 0) {
                    $sale->payments()->create(['method' => $p['method'], 'amount' => $amount, 'transaction_ref' => $p['transaction_ref'] ?? null]);
                }
            }
            $sale->update(['cost_total' => $costTotal, 'change' => $change]);

            if ($calc['promo']) {
                PromoCode::whereKey($calc['promo']->id)->increment('used_count'); // PRM-05
            }
            if ($customer && Money::cmp($due, '0', 2) > 0) {
                $customer->due = Money::add($customer->due, $due);
                $customer->save();
            }

            return $sale;
        });
    }

    /**
     * POS-10: take goods back. The refund first clears what the customer still owes on the bill.
     *
     * @param  list<array{sale_item_id: int, quantity: string|float}>  $lines
     */
    public function returnItems(Sale $sale, array $lines, ?string $refundMethod, ?string $reason): SaleReturn
    {
        return DB::transaction(function () use ($sale, $lines, $refundMethod, $reason) {
            $sale = Sale::lockForUpdate()->findOrFail($sale->id);
            if ($sale->status === 'voided') {
                throw ValidationException::withMessages(['sale' => ['This sale was cancelled, so nothing can be returned.']]);
            }
            $return = SaleReturn::create([
                'reference_no' => Numbering::next('RET'),
                'sale_id' => $sale->id,
                'shift_id' => Shift::where('user_id', auth()->id())->whereNull('closed_at')->value('id'),
                'returned_at' => now(),
                'total' => 0,
                'refund_method' => $refundMethod,
                'reason' => $reason,
                'created_by' => auth()->id(),
            ]);

            $total = '0';
            $costTotal = '0';
            foreach ($lines as $row) {
                $qty = Money::r($row['quantity'], 3);
                if (Money::cmp($qty, '0') <= 0) {
                    continue;
                }
                /** @var SaleItem $item */
                $item = $sale->items()->with(['batches', 'product'])->findOrFail($row['sale_item_id']);
                $left = Money::sub($item->quantity, $item->returned_quantity, 3);
                if (Money::cmp($qty, $left) > 0) {
                    throw ValidationException::withMessages(['items' => ['Only '.Money::qty($left)." of {$item->product_name} can still be returned."]]);
                }
                // What the customer actually paid for each unit (after all discounts, with VAT).
                $lineValue = Money::add(Money::sub($item->line_total, $item->bill_discount_share), $item->vat_amount);
                $amount = Money::cmp($qty, $left) === 0 && Money::isZero($item->returned_quantity)
                    ? $lineValue
                    : Money::div(bcmul($lineValue, $qty, 8), $item->quantity);

                // Stock goes back into the batches it came from.
                $restoreLeft = $qty;
                $lineCost = '0';
                foreach ($item->batches as $b) {
                    if (Money::cmp($restoreLeft, '0') <= 0) {
                        break;
                    }
                    $can = Money::sub($b->quantity, $b->returned_quantity, 3);
                    $put = Money::r(Money::min($can, $restoreLeft), 3);
                    if (Money::cmp($put, '0') <= 0) {
                        continue;
                    }
                    $this->stock->restore($item->product, $b->batch_id, $put, (string) $b->unit_cost, 'sale_return', $return, $return->reference_no, $reason);
                    $b->returned_quantity = Money::r(bcadd((string) $b->returned_quantity, $put, 3), 3);
                    $b->save();
                    $lineCost = bcadd($lineCost, bcmul($put, (string) $b->unit_cost, 6), 6);
                    $restoreLeft = Money::sub($restoreLeft, $put, 3);
                }

                $return->items()->create([
                    'sale_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'quantity' => $qty,
                    'amount' => $amount,
                    'cost_total' => Money::r($lineCost),
                ]);
                $item->returned_quantity = Money::r(bcadd((string) $item->returned_quantity, $qty, 3), 3);
                $item->save();
                $total = Money::add($total, $amount);
                $costTotal = Money::add($costTotal, Money::r($lineCost));
            }

            if (Money::isZero($total, 2)) {
                throw ValidationException::withMessages(['items' => ['Choose at least one item and quantity to return.']]);
            }

            $dueReduced = Money::min((string) $sale->due, $total);
            $refund = Money::sub($total, $dueReduced);
            $return->update(['total' => $total, 'cost_total' => $costTotal, 'due_reduced' => $dueReduced, 'refund_amount' => $refund, 'refund_method' => Money::cmp($refund, '0', 2) > 0 ? ($refundMethod ?? 'cash') : null]);

            $sale->due = Money::sub($sale->due, $dueReduced);
            $sale->returned_total = Money::add($sale->returned_total, $total);
            $allBack = $sale->items()->get()->every(fn (SaleItem $i) => Money::cmp($i->returned_quantity, $i->quantity) >= 0);
            $sale->status = $allBack ? 'returned' : 'partially_returned';
            $sale->save();

            if ($sale->customer_id && Money::cmp($dueReduced, '0', 2) > 0) {
                $customer = Customer::lockForUpdate()->find($sale->customer_id);
                $customer->due = Money::sub($customer->due, $dueReduced);
                $customer->save();
            }

            return $return;
        });
    }

    /** POS-11: cancel a whole sale (manager/admin). Stock goes back; nothing counts in reports. */
    public function void(Sale $sale, string $reason): Sale
    {
        return DB::transaction(function () use ($sale, $reason) {
            $sale = Sale::lockForUpdate()->findOrFail($sale->id);
            if ($sale->status === 'voided') {
                throw ValidationException::withMessages(['sale' => ['This sale is already cancelled.']]);
            }
            if ($sale->returns()->exists()) {
                throw ValidationException::withMessages(['sale' => ['Items from this sale were already returned, so it cannot be cancelled. Use Return for the rest.']]);
            }
            foreach ($sale->items()->with(['batches', 'product'])->get() as $item) {
                foreach ($item->batches as $b) {
                    $this->stock->restore($item->product, $b->batch_id, (string) $b->quantity, (string) $b->unit_cost, 'sale_void', $sale, $sale->invoice_no, $reason);
                }
            }
            if ($sale->customer_id && Money::cmp($sale->due, '0', 2) > 0) {
                $customer = Customer::lockForUpdate()->find($sale->customer_id);
                $customer->due = Money::sub($customer->due, $sale->due);
                $customer->save();
            }
            if ($sale->promo_code_id) {
                PromoCode::whereKey($sale->promo_code_id)->where('used_count', '>', 0)->decrement('used_count');
            }
            $sale->update(['status' => 'voided', 'void_reason' => $reason, 'voided_by' => auth()->id(), 'voided_at' => now()]);
            Audit::log('sale.voided', "Cancelled sale {$sale->invoice_no} of {$sale->total}: {$reason}", $sale, ['total' => (string) $sale->total, 'reason' => $reason]);

            return $sale;
        });
    }

    private function discountAmount(string $base, string $type, mixed $value): string
    {
        $value = Money::r($value ?: 0);
        if (Money::cmp($value, '0', 2) <= 0) {
            return '0.00';
        }
        $amount = $type === 'percent'
            ? Money::div(bcmul($base, Money::min($value, '100'), 6), '100')
            : $value;

        return Money::min($amount, $base);
    }
}
