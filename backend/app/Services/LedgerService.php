<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\CustomerPayment;
use App\Models\Purchase;
use App\Models\Sale;
use App\Models\Supplier;
use App\Models\SupplierPayment;
use App\Support\Money;
use App\Support\Numbering;

/**
 * Money owed between the shop and its suppliers and customers (SUP-02, PAY-05, PAY-06).
 * A payment is spread over the oldest unpaid bills first; anything left over becomes an advance.
 */
class LedgerService
{
    /** @param  array{payment_date: string, amount: string|float, method: string, transaction_ref?: ?string, note?: ?string, purchase_id?: ?int}  $data */
    public function paySupplier(Supplier $supplier, array $data): SupplierPayment
    {
        $amount = Money::r($data['amount']);
        $payment = SupplierPayment::create([
            'reference_no' => Numbering::next('SPY'),
            'supplier_id' => $supplier->id,
            'purchase_id' => $data['purchase_id'] ?? null,
            'payment_date' => $data['payment_date'],
            'amount' => $amount,
            'method' => $data['method'],
            'transaction_ref' => $data['transaction_ref'] ?? null,
            'note' => $data['note'] ?? null,
            'created_by' => auth()->id(),
        ]);

        $left = $amount;
        $bills = Purchase::where('supplier_id', $supplier->id)->where('due', '>', 0)
            ->orderByRaw('id = ? desc', [$data['purchase_id'] ?? 0]) // the chosen purchase first
            ->orderBy('purchase_date')->orderBy('id')
            ->lockForUpdate()->get();
        foreach ($bills as $bill) {
            if (Money::cmp($left, '0', 2) <= 0) {
                break;
            }
            $apply = Money::min((string) $bill->due, $left);
            $bill->paid = Money::add($bill->paid, $apply);
            $bill->due = Money::sub($bill->due, $apply);
            $bill->save();
            $left = Money::sub($left, $apply);
        }

        $supplier->balance = Money::sub($supplier->balance, $amount);
        $supplier->save();

        return $payment;
    }

    /** @param  array{payment_date: string, amount: string|float, method: string, transaction_ref?: ?string, note?: ?string, shift_id?: ?int}  $data */
    public function collectFromCustomer(Customer $customer, array $data): CustomerPayment
    {
        $amount = Money::r($data['amount']);
        $payment = CustomerPayment::create([
            'reference_no' => Numbering::next('CPY'),
            'customer_id' => $customer->id,
            'shift_id' => $data['shift_id'] ?? null,
            'payment_date' => $data['payment_date'],
            'amount' => $amount,
            'method' => $data['method'],
            'transaction_ref' => $data['transaction_ref'] ?? null,
            'note' => $data['note'] ?? null,
            'created_by' => auth()->id(),
        ]);

        $left = $amount;
        $bills = Sale::where('customer_id', $customer->id)->where('due', '>', 0)
            ->where('status', '!=', 'voided')->orderBy('sold_at')->orderBy('id')->lockForUpdate()->get();
        foreach ($bills as $bill) {
            if (Money::cmp($left, '0', 2) <= 0) {
                break;
            }
            $apply = Money::min((string) $bill->due, $left);
            $bill->paid = Money::add($bill->paid, $apply);
            $bill->due = Money::sub($bill->due, $apply);
            $bill->save();
            $left = Money::sub($left, $apply);
        }

        $customer->due = Money::sub($customer->due, $amount);
        $customer->save();

        return $payment;
    }

    /**
     * Supplier ledger (RPT-07): opening + purchases − payments − returns, with a running balance.
     *
     * @return list<array{date: string, type: string, reference: string, description: string, debit: string, credit: string, balance: string}>
     */
    public function supplierStatement(Supplier $supplier, ?string $from = null, ?string $to = null): array
    {
        $entries = [];
        foreach ($supplier->purchases()->get() as $p) {
            $entries[] = ['date' => $p->purchase_date->toDateString(), 'sort' => $p->created_at, 'type' => 'Purchase', 'reference' => $p->reference_no,
                'description' => 'Goods bought'.($p->supplier_invoice_no ? " (their bill {$p->supplier_invoice_no})" : ''), 'debit' => (string) $p->total, 'credit' => '0.00'];
        }
        foreach ($supplier->payments()->get() as $p) {
            $entries[] = ['date' => $p->payment_date->toDateString(), 'sort' => $p->created_at, 'type' => 'Payment', 'reference' => $p->reference_no,
                'description' => 'Paid by '.$p->method.($p->transaction_ref ? " ({$p->transaction_ref})" : ''), 'debit' => '0.00', 'credit' => (string) $p->amount];
        }
        foreach ($supplier->returns()->get() as $r) {
            $credit = Money::sub($r->total, $r->cash_received);
            $entries[] = ['date' => $r->return_date->toDateString(), 'sort' => $r->created_at, 'type' => 'Return', 'reference' => $r->reference_no,
                'description' => 'Goods returned'.(Money::cmp($r->cash_received, '0', 2) > 0 ? " ({$r->cash_received} refunded in cash)" : ''), 'debit' => '0.00', 'credit' => $credit];
        }

        return $this->running($entries, (string) $supplier->opening_balance, $from, $to);
    }

    /** Customer ledger (RPT-10): opening due + credit sales − collections − returns. */
    public function customerStatement(Customer $customer, ?string $from = null, ?string $to = null): array
    {
        $entries = [];
        foreach ($customer->sales()->with(['returns', 'payments'])->where('status', '!=', 'voided')->get() as $s) {
            $entries[] = ['date' => $s->sold_at->toDateString(), 'sort' => $s->sold_at, 'type' => 'Sale', 'reference' => $s->invoice_no,
                'description' => 'Bill total '.$s->total, 'debit' => (string) $s->total, 'credit' => '0.00'];
            $paidAtSale = $this->paidAtCounter($s);
            if (Money::cmp($paidAtSale, '0', 2) > 0) {
                $entries[] = ['date' => $s->sold_at->toDateString(), 'sort' => $s->sold_at, 'type' => 'Paid at counter', 'reference' => $s->invoice_no,
                    'description' => 'Paid with the bill', 'debit' => '0.00', 'credit' => $paidAtSale];
            }
            foreach ($s->returns as $r) {
                $entries[] = ['date' => $r->returned_at->toDateString(), 'sort' => $r->returned_at, 'type' => 'Return', 'reference' => $r->reference_no,
                    'description' => 'Goods returned', 'debit' => (string) $r->refund_amount, 'credit' => (string) $r->total];
            }
        }
        foreach ($customer->payments()->get() as $p) {
            $entries[] = ['date' => $p->payment_date->toDateString(), 'sort' => $p->created_at, 'type' => 'Due collected', 'reference' => $p->reference_no,
                'description' => 'Paid by '.$p->method, 'debit' => '0.00', 'credit' => (string) $p->amount];
        }

        return $this->running($entries, (string) $customer->opening_due, $from, $to);
    }

    /** Paid at the counter: the sale's payments minus change given back. */
    private function paidAtCounter(Sale $sale): string
    {
        return Money::sub((string) $sale->payments->sum('amount'), $sale->change);
    }

    /** @param  list<array<string, mixed>>  $entries */
    private function running(array $entries, string $opening, ?string $from, ?string $to): array
    {
        usort($entries, fn ($a, $b) => [$a['date'], (string) $a['sort']] <=> [$b['date'], (string) $b['sort']]);
        $balance = $opening;
        $rows = [['date' => null, 'type' => 'Opening', 'reference' => '', 'description' => 'Opening balance', 'debit' => '0.00', 'credit' => '0.00', 'balance' => Money::r($opening)]];
        foreach ($entries as $e) {
            $balance = Money::sub(Money::add($balance, $e['debit']), $e['credit']);
            unset($e['sort']);
            $e['balance'] = $balance;
            if ($from && $e['date'] < $from) {
                $rows[0]['balance'] = $balance; // brought forward
                $rows[0]['description'] = 'Balance brought forward';

                continue;
            }
            if ($to && $e['date'] > $to) {
                continue;
            }
            $rows[] = $e;
        }

        return $rows;
    }
}
