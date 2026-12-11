<?php

namespace App\Services;

use App\Models\Product;
use App\Models\ProductPriceHistory;
use App\Models\Purchase;
use App\Models\PurchaseItem;
use App\Models\PurchaseReturn;
use App\Models\Setting;
use App\Models\Supplier;
use App\Models\Unit;
use App\Support\Audit;
use App\Support\Money;
use App\Support\Numbering;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Purchase without PR/PO/approval (PUR-01..08): saving it adds stock at once.
 * Each line becomes a batch (EXY-02). Discount, transport and other costs are spread over
 * the lines by value, so each batch carries its real (landed) cost per base unit.
 */
class PurchaseService
{
    public function __construct(private StockService $stock, private LedgerService $ledger) {}

    /** @param  array<string, mixed>  $data  validated purchase */
    public function create(array $data): Purchase
    {
        return DB::transaction(function () use ($data) {
            $purchase = new Purchase(['reference_no' => Numbering::next('PUR'), 'created_by' => auth()->id()]);
            $this->fill($purchase, $data);

            $paid = Money::min(Money::r($data['paid'] ?? 0), (string) $purchase->total);
            if (Money::cmp($paid, '0', 2) > 0) {
                $this->ledger->paySupplier($purchase->supplier, [
                    'purchase_id' => $purchase->id,
                    'payment_date' => $purchase->purchase_date->toDateString(),
                    'amount' => $paid,
                    'method' => $data['payment_method'] ?? 'cash',
                    'transaction_ref' => $data['transaction_ref'] ?? null,
                    'note' => 'Paid with purchase '.$purchase->reference_no,
                ]);
                $purchase->refresh();
            }
            $purchase->update(['payment_method' => $data['payment_method'] ?? null]);

            return $purchase;
        });
    }

    /** PUR-07: Admin only, and only while no batch of this purchase has been sold, wasted or returned. */
    public function update(Purchase $purchase, array $data): Purchase
    {
        return DB::transaction(function () use ($purchase, $data) {
            $this->assertEditable($purchase);
            if ((int) $data['supplier_id'] !== (int) $purchase->supplier_id && Money::cmp((string) $purchase->paid, '0', 2) > 0) {
                throw ValidationException::withMessages(['supplier_id' => ['Money was already paid to this supplier for this purchase, so the supplier cannot be changed. Delete the purchase and enter it again for the right supplier.']]);
            }
            $before = $purchase->only(['total', 'supplier_id']);
            $this->reverse($purchase, 'purchase_edit');
            $this->fill($purchase, $data);
            Audit::log('purchase.edited', "Edited purchase {$purchase->reference_no} (total {$before['total']} → {$purchase->total})", $purchase, $before);

            return $purchase;
        });
    }

    public function delete(Purchase $purchase): void
    {
        DB::transaction(function () use ($purchase) {
            $this->assertEditable($purchase);
            $this->reverse($purchase, 'purchase_delete');

            // The payment made together with this purchase was part of the same (wrong) entry: cancel it too.
            // Payments made later stay, and simply become an advance with the supplier.
            $withPurchase = $purchase->payments()->where('note', 'Paid with purchase '.$purchase->reference_no)->get();
            $refunded = '0';
            foreach ($withPurchase as $payment) {
                $refunded = Money::add($refunded, (string) $payment->amount);
                $payment->delete();
            }
            if (Money::cmp($refunded, '0', 2) > 0) {
                $supplier = Supplier::lockForUpdate()->find($purchase->supplier_id);
                $supplier->balance = Money::add($supplier->balance, $refunded);
                $supplier->save();
            }

            Audit::log('purchase.deleted', "Deleted purchase {$purchase->reference_no} of {$purchase->total}".(Money::cmp($refunded, '0', 2) > 0 ? " and its payment of {$refunded}" : ''), $purchase, $purchase->only(['reference_no', 'total', 'paid', 'supplier_id']));
            $purchase->delete();
        });
    }

    public function assertEditable(Purchase $purchase): void
    {
        if ($reason = $this->editBlockReason($purchase)) {
            throw ValidationException::withMessages(['purchase' => [$reason]]);
        }
    }

    /**
     * Why a saved purchase can no longer be changed or deleted, or null when it still can.
     * Uses already-loaded relations (items.batch, items.product, returns_exists) when the caller loaded them.
     */
    public function editBlockReason(Purchase $purchase): ?string
    {
        if (! auth()->user()?->isSuperAdmin()) {
            return 'Only an Admin can change or delete a saved purchase.';
        }
        $returned = $purchase->getAttribute('returns_exists') ?? $purchase->returns()->exists();
        if ($returned) {
            return 'Goods from this purchase were returned to the supplier, so it cannot be changed.';
        }
        $items = $purchase->relationLoaded('items') ? $purchase->items : $purchase->items()->with('batch', 'product:id,name')->get();
        foreach ($items as $item) {
            if (! $item->batch || ! $item->batch->isUntouched()) {
                return "Some {$item->product?->name} from this purchase has already been sold or used, so it cannot be changed.";
            }
        }

        return null;
    }

    /**
     * PUR-08: send goods back to the supplier. The value first reduces what the shop still owes on this
     * purchase; anything beyond that the supplier pays back in cash.
     *
     * @param  list<array{purchase_item_id: int, quantity: string|float}>  $lines  quantities in base units
     */
    public function returnGoods(Purchase $purchase, array $lines, string $date, ?string $note): PurchaseReturn
    {
        return DB::transaction(function () use ($purchase, $lines, $date, $note) {
            $purchase = Purchase::lockForUpdate()->findOrFail($purchase->id);
            $return = PurchaseReturn::create([
                'reference_no' => Numbering::next('PRT'),
                'purchase_id' => $purchase->id,
                'supplier_id' => $purchase->supplier_id,
                'return_date' => $date,
                'total' => 0,
                'note' => $note,
                'created_by' => auth()->id(),
            ]);

            $total = '0';
            foreach ($lines as $line) {
                $qty = Money::r($line['quantity'], 3);
                if (Money::cmp($qty, '0') <= 0) {
                    continue;
                }
                /** @var PurchaseItem $item */
                $item = $purchase->items()->with('batch', 'product')->lockForUpdate()->findOrFail($line['purchase_item_id']);
                $returnable = Money::sub($item->base_quantity, $item->returned_quantity, 3);
                if ($item->batch) {
                    $returnable = Money::min($returnable, (string) $item->batch->quantity_remaining);
                }
                if (Money::cmp($qty, $returnable) > 0) {
                    throw ValidationException::withMessages(['items' => ['Only '.Money::qty($returnable)." of {$item->product->name} from this purchase can be returned (the rest was sold or used)."]]);
                }
                $this->stock->consume($item->product, $qty, 'purchase_return', $return, $return->reference_no, $item->batch?->id, allowExpired: true, allowNegative: false);
                $value = Money::mul($qty, $item->landed_cost);
                $return->items()->create([
                    'purchase_item_id' => $item->id,
                    'product_id' => $item->product_id,
                    'batch_id' => $item->batch?->id,
                    'quantity' => $qty,
                    'unit_cost' => $item->landed_cost,
                    'total' => $value,
                ]);
                $item->returned_quantity = Money::r(bcadd((string) $item->returned_quantity, $qty, 3), 3);
                $item->save();
                $total = Money::add($total, $value);
            }

            if (Money::isZero($total, 2)) {
                throw ValidationException::withMessages(['items' => ['Choose at least one item and quantity to return.']]);
            }

            $dueReduced = Money::min((string) $purchase->due, $total);
            $cash = Money::sub($total, $dueReduced);
            $return->update(['total' => $total, 'cash_received' => $cash]);

            $purchase->returned_total = Money::add($purchase->returned_total, $total);
            $purchase->due = Money::sub($purchase->due, $dueReduced);
            $purchase->save();

            $supplier = Supplier::lockForUpdate()->find($purchase->supplier_id);
            $supplier->balance = Money::sub($supplier->balance, $dueReduced);
            $supplier->save();

            return $return;
        });
    }

    /** Lines, totals, batches, cost prices and the supplier's balance for a new or edited purchase. */
    private function fill(Purchase $purchase, array $data): void
    {
        $items = $data['items'];
        $products = Product::whereIn('id', array_column($items, 'product_id'))->get()->keyBy('id');
        $units = Unit::all()->keyBy('id');

        // Lines and subtotal first; landed cost needs the subtotal.
        $lines = [];
        $subtotal = '0';
        foreach ($items as $i => $row) {
            $product = $products[$row['product_id']];
            $unitId = (int) ($row['unit_id'] ?? $product->unit_id);
            $factor = $this->conversion($product, $units[$unitId] ?? null, $units, $i);
            $qty = Money::r($row['quantity'], 3);
            $baseQty = Money::r(bcmul($qty, $factor, 6), 3);
            if (Money::cmp($baseQty, '0') <= 0) {
                throw ValidationException::withMessages(["items.{$i}.quantity" => ['Quantity is too small.']]);
            }
            if ($product->track_expiry && empty($row['expiry_date'])) {
                throw ValidationException::withMessages(["items.{$i}.expiry_date" => ["{$product->name} tracks expiry: enter the expiry date."]]);
            }
            $lineTotal = Money::mul($qty, $row['unit_cost']);
            $subtotal = Money::add($subtotal, $lineTotal);
            $lines[] = compact('product', 'unitId', 'factor', 'qty', 'baseQty', 'lineTotal', 'row');
        }

        $discount = Money::r($data['discount'] ?? 0);
        $transport = Money::r($data['transport_cost'] ?? 0);
        $other = Money::r($data['other_cost'] ?? 0);
        if (Money::cmp($discount, $subtotal, 2) > 0) {
            throw ValidationException::withMessages(['discount' => ['The discount cannot be more than the goods total.']]);
        }
        $total = Money::r(Money::add(Money::sub($subtotal, $discount), $transport, $other));
        $extra = Money::sub(Money::add($transport, $other), $discount);

        $isNew = ! $purchase->exists;
        $purchase->fill([
            'supplier_id' => $data['supplier_id'],
            'purchase_date' => $data['purchase_date'],
            'supplier_invoice_no' => $data['supplier_invoice_no'] ?? null,
            'subtotal' => $subtotal,
            'discount' => $discount,
            'transport_cost' => $transport,
            'other_cost' => $other,
            'total' => $total,
            'note' => $data['note'] ?? null,
        ]);
        if ($isNew) {
            $purchase->paid = 0;
        }
        $paidAlready = (string) $purchase->paid;
        $purchase->due = Money::max('0', Money::sub($total, $paidAlready));
        $purchase->save();

        $costing = Setting::get('stock', 'costing_method', 'weighted_average');
        $canChangePrice = (bool) auth()->user()?->can('products.change_price');

        foreach ($lines as $line) {
            ['product' => $product, 'row' => $row] = $line;
            $share = Money::cmp($subtotal, '0', 2) > 0 ? bcdiv(bcmul($extra, $line['lineTotal'], 8), $subtotal, 8) : '0';
            $landedLine = bcadd($line['lineTotal'], $share, 8);
            $landedUnit = Money::div($landedLine, $line['baseQty'], 4);

            $item = $purchase->items()->create([
                'product_id' => $product->id,
                'unit_id' => $line['unitId'],
                'quantity' => $line['qty'],
                'conversion_factor' => $line['factor'],
                'base_quantity' => $line['baseQty'],
                'unit_cost' => Money::r($row['unit_cost']),
                'line_total' => $line['lineTotal'],
                'landed_cost' => $landedUnit,
                'new_sale_price' => $row['new_sale_price'] ?? null,
                'batch_no' => $row['batch_no'] ?? null,
                'mfg_date' => $row['mfg_date'] ?? null,
                'expiry_date' => $row['expiry_date'] ?? null,
            ]);

            $product = Product::lockForUpdate()->find($product->id);
            $oldCost = (string) $product->cost_price;
            $oldSale = (string) $product->sale_price;
            $oldStock = Money::max('0', (string) $product->stock_qty);

            // PUR-06: weighted average cost, or the latest purchase cost, per settings.
            $newCost = $costing === 'last_purchase' || Money::isZero($oldStock)
                ? Money::r($landedUnit)
                : Money::div(bcadd(bcmul($oldStock, $oldCost, 8), bcmul($line['baseQty'], $landedUnit, 8), 8), bcadd($oldStock, $line['baseQty'], 3), 2);

            $this->stock->receive($product, $line['baseQty'], $landedUnit, 'purchase', $purchase, $purchase->reference_no, [
                'purchase_item_id' => $item->id,
                'batch_no' => $row['batch_no'] ?? null,
                'mfg_date' => $row['mfg_date'] ?? null,
                'expiry_date' => $row['expiry_date'] ?? null,
            ]);

            $product->refresh();
            $product->cost_price = $newCost;
            if (! empty($row['new_sale_price']) && $canChangePrice) {
                $product->sale_price = Money::r($row['new_sale_price']);
            }
            $product->saveQuietly();

            if (Money::cmp($oldCost, $product->cost_price, 2) !== 0 || Money::cmp($oldSale, $product->sale_price, 2) !== 0) {
                ProductPriceHistory::create([
                    'product_id' => $product->id,
                    'old_cost_price' => $oldCost,
                    'new_cost_price' => $product->cost_price,
                    'old_sale_price' => $oldSale,
                    'new_sale_price' => $product->sale_price,
                    'source' => 'purchase',
                    'changed_by' => auth()->id(),
                ]);
            }
        }

        $supplier = Supplier::lockForUpdate()->find($purchase->supplier_id);
        $supplier->balance = Money::add($supplier->balance, $total);
        $supplier->save();
        $purchase->setRelation('supplier', $supplier);
    }

    /** Take a purchase's stock and amount back out before an edit or delete. */
    private function reverse(Purchase $purchase, string $type): void
    {
        foreach ($purchase->items()->with('batch')->get() as $item) {
            if ($item->batch) {
                $this->stock->removeBatch($item->batch, $type, $purchase, $purchase->reference_no);
                $item->batch->delete();
            }
        }
        $purchase->items()->delete();

        $supplier = Supplier::lockForUpdate()->find($purchase->supplier_id);
        $supplier->balance = Money::sub($supplier->balance, $purchase->total);
        $supplier->save();
    }

    /** UNT-02: how many base (product) units one purchase unit holds. */
    private function conversion(Product $product, ?Unit $unit, $units, int $index): string
    {
        if (! $unit || $unit->id === $product->unit_id) {
            return '1';
        }
        // Bought in a bigger unit built on the product's unit (box of 12 pcs).
        if ($unit->base_unit_id === $product->unit_id) {
            return (string) $unit->conversion_factor;
        }
        // Product is kept in a smaller unit of the purchase unit (product in gm, bought in kg).
        $productUnit = $units[$product->unit_id];
        if ($productUnit->base_unit_id === $unit->id && Money::cmp($productUnit->conversion_factor, '0', 4) > 0) {
            return bcdiv('1', (string) $productUnit->conversion_factor, 6);
        }
        // Both built on the same base unit (gm and kg on the same base).
        if ($unit->base_unit_id && $unit->base_unit_id === $productUnit->base_unit_id) {
            return bcdiv((string) $unit->conversion_factor, (string) $productUnit->conversion_factor, 6);
        }

        throw ValidationException::withMessages(["items.{$index}.unit_id" => ["{$unit->name} cannot be converted to {$productUnit->name} for {$product->name}."]]);
    }
}
