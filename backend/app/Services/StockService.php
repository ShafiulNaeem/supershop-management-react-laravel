<?php

namespace App\Services;

use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\Setting;
use App\Models\StockMovement;
use App\Support\Money;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Validation\ValidationException;

/**
 * The only place stock changes (INV-01, INV-02).
 * Every change updates products.stock_qty, the batch it touches, and writes a stock_movements row.
 * Callers run these inside a DB transaction.
 */
class StockService
{
    /**
     * Put stock in as a new batch (purchase, positive adjustment, opening stock).
     *
     * @param  array{batch_no?: ?string, mfg_date?: mixed, expiry_date?: mixed, purchase_item_id?: ?int}  $batch
     */
    public function receive(Product $product, string $quantity, string $unitCost, string $type, ?Model $reference, ?string $referenceNo, array $batch = [], ?string $note = null, string $source = 'purchase'): ProductBatch
    {
        $created = ProductBatch::create([
            'product_id' => $product->id,
            'purchase_item_id' => $batch['purchase_item_id'] ?? null,
            'batch_no' => $batch['batch_no'] ?? null,
            'mfg_date' => $batch['mfg_date'] ?? null,
            'expiry_date' => $batch['expiry_date'] ?? null,
            'unit_cost' => $unitCost,
            'quantity_in' => $quantity,
            'quantity_remaining' => $quantity,
            'source' => $source,
        ]);

        $this->move($product, $created, $type, $quantity, $unitCost, $reference, $referenceNo, $note);

        return $created;
    }

    /**
     * Take stock out First-Expiry-First-Out (EXY-03). Expired batches are skipped unless $allowExpired
     * (waste of expired goods). With a $batchId only that batch is used.
     *
     * @return list<array{batch_id: ?int, quantity: string, unit_cost: string}> where the stock came from
     */
    public function consume(Product $product, string $quantity, string $type, ?Model $reference, ?string $referenceNo, ?int $batchId = null, bool $allowExpired = false, ?bool $allowNegative = null, ?string $note = null): array
    {
        $allowNegative ??= (bool) Setting::get('stock', 'allow_negative_stock', false);
        $left = $quantity;
        $taken = [];

        $batches = ProductBatch::where('product_id', $product->id)
            ->where('quantity_remaining', '>', 0)
            ->when($batchId, fn ($q) => $q->whereKey($batchId))
            ->when(! $allowExpired, fn ($q) => $q->where(fn ($w) => $w->whereNull('expiry_date')->orWhere('expiry_date', '>=', today()->toDateString())))
            ->orderByRaw('expiry_date is null')   // batches with a date first…
            ->orderBy('expiry_date')               // …earliest expiry first…
            ->orderBy('id')                        // …then oldest stock
            ->lockForUpdate()
            ->get();

        foreach ($batches as $batch) {
            if (Money::cmp($left, '0') <= 0) {
                break;
            }
            $take = Money::min((string) $batch->quantity_remaining, $left);
            $take = Money::r($take, 3);
            $batch->quantity_remaining = Money::sub($batch->quantity_remaining, $take, 3);
            $batch->save();
            $this->move($product, $batch, $type, '-'.$take, (string) $batch->unit_cost, $reference, $referenceNo, $note);
            $taken[] = ['batch_id' => $batch->id, 'quantity' => $take, 'unit_cost' => (string) $batch->unit_cost];
            $left = Money::sub($left, $take, 3);
        }

        if (Money::cmp($left, '0') > 0) {
            if (! $allowNegative || $batchId) {
                $available = Money::sub($quantity, $left, 3);
                $expiredQty = $allowExpired ? '0' : (string) ProductBatch::where('product_id', $product->id)
                    ->where('quantity_remaining', '>', 0)->whereNotNull('expiry_date')
                    ->where('expiry_date', '<', today()->toDateString())->sum('quantity_remaining');
                $message = "Not enough stock for {$product->name}. Available: ".Money::qty($available);
                if (Money::cmp($expiredQty, '0') > 0) {
                    $message .= ' ('.Money::qty($expiredQty).' more are expired and cannot be sold)';
                }
                throw ValidationException::withMessages(['stock' => [$message.'.']]);
            }
            // INV-06: negative stock allowed by settings; no batch to take from, cost at the product's cost price.
            $this->move($product, null, $type, '-'.$left, (string) $product->cost_price, $reference, $referenceNo, $note);
            $taken[] = ['batch_id' => null, 'quantity' => $left, 'unit_cost' => (string) $product->cost_price];
        }

        return $taken;
    }

    /** Put stock back into the batch it came from (returns, voids). A missing batch gets a new one. */
    public function restore(Product $product, ?int $batchId, string $quantity, string $unitCost, string $type, ?Model $reference, ?string $referenceNo, ?string $note = null): void
    {
        $batch = $batchId ? ProductBatch::lockForUpdate()->find($batchId) : null;
        if (! $batch) {
            $batch = ProductBatch::create([
                'product_id' => $product->id,
                'unit_cost' => $unitCost,
                'quantity_in' => $quantity,
                'quantity_remaining' => 0,
                'source' => 'return',
            ]);
        }
        $batch->quantity_remaining = Money::r(bcadd((string) $batch->quantity_remaining, $quantity, 3), 3);
        $batch->save();

        $this->move($product, $batch, $type, $quantity, $unitCost, $reference, $referenceNo, $note);
    }

    /** Remove a batch's whole quantity (purchase edit/delete), only when it is untouched. */
    public function removeBatch(ProductBatch $batch, string $type, ?Model $reference, ?string $referenceNo): void
    {
        $product = $batch->product()->lockForUpdate()->first();
        $qty = (string) $batch->quantity_remaining;
        $batch->quantity_remaining = 0;
        $batch->save();
        $this->move($product, $batch, $type, '-'.$qty, (string) $batch->unit_cost, $reference, $referenceNo);
    }

    private function move(Product $product, ?ProductBatch $batch, string $type, string $quantity, string $unitCost, ?Model $reference, ?string $referenceNo, ?string $note = null): void
    {
        $product->refresh();
        $product->stock_qty = Money::r(bcadd((string) $product->stock_qty, $quantity, 3), 3);
        $product->saveQuietly();

        StockMovement::create([
            'product_id' => $product->id,
            'batch_id' => $batch?->id,
            'type' => $type,
            'quantity' => $quantity,
            'unit_cost' => $unitCost,
            'balance_after' => $product->stock_qty,
            'reference_type' => $reference?->getMorphClass(),
            'reference_id' => $reference?->getKey(),
            'reference_no' => $referenceNo,
            'note' => $note,
            'user_id' => auth()->id(),
        ]);
    }
}
