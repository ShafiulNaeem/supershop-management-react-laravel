<?php

namespace Tests\Feature\Api;

use App\Models\Customer;
use App\Models\Product;
use App\Models\ProductBatch;
use App\Models\PromoCode;
use App\Models\Purchase;
use App\Models\Sale;
use App\Models\Setting;
use App\Models\Subcategory;
use App\Models\Supplier;
use App\Models\Unit;
use App\Models\User;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;

/** End-to-end money and stock flows: purchase → stock → sale → return/void → reports. */
class TradingFlowTest extends ApiTestCase
{
    private Unit $pcs;

    private Unit $box;

    private Supplier $supplier;

    private ?int $categoryId = null;

    protected function setUp(): void
    {
        parent::setUp();
        $this->pcs = $this->unit();
        $this->box = Unit::create(['name' => 'Box', 'short_name' => 'box', 'base_unit_id' => $this->pcs->id, 'conversion_factor' => 12]);
        $this->supplier = Supplier::create(['name' => 'Fresh Foods Ltd', 'opening_balance' => 1000, 'balance' => 1000]);
    }

    private function admin(): User
    {
        return $this->actingAsRole('Admin');
    }

    private function product(array $attrs = []): Product
    {
        $this->categoryId ??= $this->category()->id;

        return Product::create($attrs + [
            'name' => 'Milk 1L', 'category_id' => $this->categoryId, 'unit_id' => $this->pcs->id,
            'cost_price' => 0, 'sale_price' => 100, 'vat_percent' => 0,
        ]);
    }

    private function purchase(array $items, array $extra = []): array
    {
        return $this->postJson('/api/v1/purchases', $extra + [
            'supplier_id' => $this->supplier->id,
            'purchase_date' => today()->toDateString(),
            'items' => $items,
        ])->assertCreated()->json('data');
    }

    public function test_purchase_in_boxes_adds_pieces_with_landed_cost_and_supplier_due(): void
    {
        $this->admin();
        $milk = $this->product();

        $data = $this->purchase([
            ['product_id' => $milk->id, 'unit_id' => $this->box->id, 'quantity' => 2, 'unit_cost' => 840, 'new_sale_price' => 95],
        ], ['discount' => 80, 'transport_cost' => 200, 'paid' => 500, 'payment_method' => 'cash']);

        // 2 boxes = 24 pcs; goods 1680 − 80 + 200 = 1800 → 75 per piece landed.
        $this->assertSame('1800.00', $data['total']);
        $this->assertSame('500.00', $data['paid']);
        $this->assertSame('1300.00', $data['due']);
        $this->assertSame('24.000', $data['items'][0]['base_quantity']);
        $this->assertSame('75.0000', $data['items'][0]['landed_cost']);

        $milk->refresh();
        $this->assertSame('24.000', $milk->stock_qty);
        $this->assertSame('75.00', $milk->cost_price);
        $this->assertSame('95.00', $milk->sale_price);
        // Opening 1000 + 1800 − 500 paid.
        $this->assertSame('2300.00', $this->supplier->fresh()->balance);
        $this->assertDatabaseHas('product_price_histories', ['product_id' => $milk->id, 'source' => 'purchase']);
        $this->assertDatabaseHas('stock_movements', ['product_id' => $milk->id, 'type' => 'purchase', 'quantity' => 24]);
        $this->assertMatchesRegularExpression('/^PUR-\d{8}-0001$/', $data['reference_no']);
    }

    public function test_weighted_average_cost_and_supplier_payment_clears_oldest_bills_first(): void
    {
        $this->admin();
        $rice = $this->product(['name' => 'Rice']);
        $first = $this->purchase([['product_id' => $rice->id, 'quantity' => 10, 'unit_cost' => 50]]);
        $second = $this->purchase([['product_id' => $rice->id, 'quantity' => 10, 'unit_cost' => 70]]);
        $this->assertSame('60.00', $rice->fresh()->cost_price);

        $this->postJson("/api/v1/suppliers/{$this->supplier->id}/payments", [
            'amount' => 600, 'payment_date' => today()->toDateString(), 'method' => 'bkash', 'transaction_ref' => 'TX1',
        ])->assertCreated();

        $this->assertSame('0.00', Purchase::find($first['id'])->due);
        $this->assertSame('600.00', Purchase::find($second['id'])->due);
        $this->assertSame('1600.00', $this->supplier->fresh()->balance); // 1000 + 500 + 700 − 600

        $ledger = $this->getJson("/api/v1/suppliers/{$this->supplier->id}/ledger")->assertOk()->json();
        $this->assertSame('1600.00', collect($ledger['data'])->last()['balance']);
    }

    public function test_expiry_product_needs_expiry_date_and_pos_sells_first_expiring_batch_skipping_expired(): void
    {
        $this->admin();
        $yogurt = $this->product(['name' => 'Yogurt', 'track_expiry' => true]);

        $this->postJson('/api/v1/purchases', [
            'supplier_id' => $this->supplier->id, 'purchase_date' => today()->toDateString(),
            'items' => [['product_id' => $yogurt->id, 'quantity' => 5, 'unit_cost' => 40]],
        ])->assertStatus(422)->assertJsonValidationErrors('items.0.expiry_date');

        $this->purchase([
            ['product_id' => $yogurt->id, 'quantity' => 5, 'unit_cost' => 40, 'batch_no' => 'LATE', 'expiry_date' => today()->addDays(20)->toDateString()],
            ['product_id' => $yogurt->id, 'quantity' => 5, 'unit_cost' => 42, 'batch_no' => 'SOON', 'expiry_date' => today()->addDays(3)->toDateString()],
        ]);
        // An expired batch (entered as opening stock) must never be sold.
        ProductBatch::create(['product_id' => $yogurt->id, 'batch_no' => 'OLD', 'expiry_date' => today()->subDay(), 'unit_cost' => 30, 'quantity_in' => 4, 'quantity_remaining' => 4, 'source' => 'opening']);
        $yogurt->increment('stock_qty', 4);

        $sale = $this->postJson('/api/v1/sales', [
            'items' => [['product_id' => $yogurt->id, 'quantity' => 7]],
            'payments' => [['method' => 'cash', 'amount' => 1000]],
        ])->assertCreated()->json('data');

        $this->assertSame('700.00', $sale['total']);
        $this->assertSame('300.00', $sale['change']);
        $this->assertMatchesRegularExpression('/^INV-\d{8}-0001$/', $sale['invoice_no']);
        $this->assertSame('0.000', ProductBatch::where('batch_no', 'SOON')->value('quantity_remaining'));
        $this->assertSame('3.000', ProductBatch::where('batch_no', 'LATE')->value('quantity_remaining'));
        $this->assertSame('4.000', ProductBatch::where('batch_no', 'OLD')->value('quantity_remaining'));
        // Cost at sale = 5×42 + 2×40 = 290.
        $this->assertSame('290.00', Sale::first()->cost_total);

        // Only 3 sellable left (4 more are expired).
        $this->postJson('/api/v1/sales', [
            'items' => [['product_id' => $yogurt->id, 'quantity' => 5]],
            'payments' => [['method' => 'cash', 'amount' => 500]],
        ])->assertStatus(422)->assertJsonValidationErrors('stock');

        // WST-04: waste the expired batch in one click.
        $batch = ProductBatch::where('batch_no', 'OLD')->first();
        $this->postJson("/api/v1/batches/{$batch->id}/waste")->assertCreated()->assertJsonPath('data.total_cost', '120.00');
        $this->assertSame('3.000', $yogurt->fresh()->stock_qty);
    }

    public function test_cashier_discount_limit_split_payment_due_sale_and_vat(): void
    {
        $this->admin();
        $soap = $this->product(['name' => 'Soap', 'sale_price' => 50, 'vat_percent' => 5]);
        $this->purchase([['product_id' => $soap->id, 'quantity' => 100, 'unit_cost' => 30]]);
        $customer = Customer::create(['name' => 'Rahim', 'phone' => '01811111111']);

        $this->actingAsRole('Cashier');
        // 20% off is over the 10% cashier limit.
        $this->postJson('/api/v1/sales', [
            'items' => [['product_id' => $soap->id, 'quantity' => 2, 'discount_type' => 'percent', 'discount_value' => 20]],
            'payments' => [['method' => 'cash', 'amount' => 100]],
        ])->assertStatus(422)->assertJsonValidationErrors('discount');

        // Unpaid part without a customer is refused.
        $this->postJson('/api/v1/sales', [
            'items' => [['product_id' => $soap->id, 'quantity' => 4]],
            'payments' => [['method' => 'cash', 'amount' => 100]],
        ])->assertStatus(422)->assertJsonValidationErrors('payments');

        // 4 × 50 = 200, 10 off the bill → 190, VAT 5% → 9.50, total 199.50.
        $sale = $this->postJson('/api/v1/sales', [
            'customer_id' => $customer->id,
            'items' => [['product_id' => $soap->id, 'quantity' => 4]],
            'bill_discount_type' => 'amount', 'bill_discount_value' => 10,
            'payments' => [['method' => 'cash', 'amount' => 100], ['method' => 'bkash', 'amount' => 50, 'transaction_ref' => 'BK1']],
        ])->assertCreated()->json('data');

        $this->assertSame('9.50', $sale['vat_total']);
        $this->assertSame('199.50', $sale['total']);
        $this->assertSame('49.50', $sale['due']);
        $this->assertSame('49.50', $customer->fresh()->due);
        $this->assertCount(2, $sale['payments']);

        // Collect the due later.
        $this->postJson("/api/v1/customers/{$customer->id}/payments", ['amount' => 49.5, 'payment_date' => today()->toDateString(), 'method' => 'cash'])->assertCreated();
        $this->assertSame('0.00', $customer->fresh()->due);
        $this->assertSame('0.00', Sale::find($sale['id'])->due);
    }

    public function test_promo_code_rules_and_usage_count(): void
    {
        $this->admin();
        $oil = $this->product(['name' => 'Oil', 'sale_price' => 200]);
        $this->purchase([['product_id' => $oil->id, 'quantity' => 20, 'unit_cost' => 150]]);
        $this->postJson('/api/v1/promo-codes', [
            'code' => 'eid10', 'type' => 'percent', 'value' => 10, 'max_discount' => 50, 'min_amount' => 300,
            'applies_to' => 'all', 'usage_limit' => 1, 'is_active' => true,
        ])->assertCreated()->assertJsonPath('data.code', 'EID10');

        $this->postJson('/api/v1/promo-codes/check', ['code' => 'EID10', 'bill_amount' => 200, 'lines' => [['product_id' => $oil->id, 'amount' => 200]]])
            ->assertStatus(422)->assertJsonValidationErrors('promo_code');

        // 1000 × 10% = 100, capped at 50.
        $sale = $this->postJson('/api/v1/sales', [
            'items' => [['product_id' => $oil->id, 'quantity' => 5]], 'promo_code' => 'eid10',
            'payments' => [['method' => 'card', 'amount' => 950, 'transaction_ref' => 'C1']],
        ])->assertCreated()->json('data');
        $this->assertSame('50.00', $sale['promo_discount']);
        $this->assertSame('950.00', $sale['total']);
        $this->assertSame(1, PromoCode::first()->used_count);

        $this->postJson('/api/v1/sales', [
            'items' => [['product_id' => $oil->id, 'quantity' => 5]], 'promo_code' => 'EID10',
            'payments' => [['method' => 'cash', 'amount' => 1000]],
        ])->assertStatus(422)->assertJsonValidationErrors('promo_code');
    }

    public function test_sale_return_puts_stock_back_and_reduces_due_first_then_void_rules(): void
    {
        $this->admin();
        $tea = $this->product(['name' => 'Tea', 'sale_price' => 100]);
        $this->purchase([['product_id' => $tea->id, 'quantity' => 10, 'unit_cost' => 60]]);
        $customer = Customer::create(['name' => 'Karim']);

        $sale = $this->postJson('/api/v1/sales', [
            'customer_id' => $customer->id,
            'items' => [['product_id' => $tea->id, 'quantity' => 3]],
            'payments' => [['method' => 'cash', 'amount' => 200]],
        ])->assertCreated()->json('data');
        $this->assertSame('100.00', $customer->fresh()->due);

        // Return 2 (worth 200): 100 clears the due, 100 is refunded.
        $ret = $this->postJson("/api/v1/sales/{$sale['id']}/returns", [
            'items' => [['sale_item_id' => $sale['items'][0]['id'], 'quantity' => 2]], 'refund_method' => 'cash', 'reason' => 'Damaged pack',
        ])->assertCreated()->json('data');
        $this->assertSame('100.00', $ret['due_reduced']);
        $this->assertSame('100.00', $ret['refund_amount']);
        $this->assertSame('0.00', $customer->fresh()->due);
        $this->assertSame('9.000', $tea->fresh()->stock_qty);

        // Cannot return more than was sold.
        $this->postJson("/api/v1/sales/{$sale['id']}/returns", ['items' => [['sale_item_id' => $sale['items'][0]['id'], 'quantity' => 2]]])
            ->assertStatus(422);
        // A sale with returns cannot be voided.
        $this->postJson("/api/v1/sales/{$sale['id']}/void", ['reason' => 'Mistake'])->assertStatus(422);

        $second = $this->postJson('/api/v1/sales', ['items' => [['product_id' => $tea->id, 'quantity' => 4]], 'payments' => [['method' => 'cash', 'amount' => 400]]])->json('data');
        $this->actingAsRole('Cashier');
        $this->postJson("/api/v1/sales/{$second['id']}/void", ['reason' => 'Mistake'])->assertForbidden();
        $this->actingAsRole('Manager');
        $this->postJson("/api/v1/sales/{$second['id']}/void", ['reason' => 'Wrong items scanned'])->assertOk()->assertJsonPath('data.status', 'voided');
        $this->assertSame('9.000', $tea->fresh()->stock_qty);
        $this->assertDatabaseHas('audit_logs', ['action' => 'sale.voided']);
    }

    public function test_purchase_list_says_which_rows_can_be_edited_and_delete_undoes_stock_and_supplier_balance(): void
    {
        $admin = $this->admin();
        Sanctum::actingAs($admin);
        $before = (string) $this->supplier->fresh()->balance;
        $rice = $this->product(['name' => 'Rice', 'sale_price' => 80]);
        $oil = $this->product(['name' => 'Oil', 'sale_price' => 200]);
        $keep = $this->purchase([['product_id' => $rice->id, 'quantity' => 5, 'unit_cost' => 60]]);
        $gone = $this->purchase([['product_id' => $oil->id, 'quantity' => 4, 'unit_cost' => 150]]);

        $this->postJson('/api/v1/sales', ['items' => [['product_id' => $rice->id, 'quantity' => 1]], 'payments' => [['method' => 'cash', 'amount' => 80]]])->assertCreated();

        $rows = collect($this->getJson('/api/v1/purchases')->assertOk()->json('data'))->keyBy('id');
        $this->assertFalse($rows[$keep['id']]['editable']);
        $this->assertStringContainsString('already been sold', $rows[$keep['id']]['not_editable_reason']);
        $this->assertTrue($rows[$gone['id']]['editable']);
        $this->assertNull($rows[$gone['id']]['not_editable_reason']);
        $this->assertArrayNotHasKey('items', $rows[$gone['id']]);

        $this->deleteJson("/api/v1/purchases/{$gone['id']}")->assertOk();
        $this->assertSame('0.000', $oil->fresh()->stock_qty);
        $this->assertSame(bcadd($before, '300', 2), (string) $this->supplier->fresh()->balance);
        $this->getJson("/api/v1/purchases/{$gone['id']}")->assertNotFound();

        // A purchase paid for at once: deleting it cancels that payment too, so the balance is as before.
        $balance = (string) $this->supplier->fresh()->balance;
        $paid = $this->purchase([['product_id' => $oil->id, 'quantity' => 2, 'unit_cost' => 150]], ['paid' => 100, 'payment_method' => 'cash']);
        $this->assertSame(bcadd($balance, '200', 2), (string) $this->supplier->fresh()->balance);
        $other = Supplier::create(['name' => 'Other supplier']);
        $this->putJson("/api/v1/purchases/{$paid['id']}", [
            'supplier_id' => $other->id, 'purchase_date' => today()->toDateString(),
            'items' => [['product_id' => $oil->id, 'quantity' => 2, 'unit_cost' => 150]],
        ])->assertStatus(422)->assertJsonValidationErrors('supplier_id');
        $this->deleteJson("/api/v1/purchases/{$paid['id']}")->assertOk();
        $this->assertSame($balance, (string) $this->supplier->fresh()->balance);
        $this->assertDatabaseMissing('supplier_payments', ['purchase_id' => $paid['id']]);

        $this->actingAsRole('Manager');
        $this->assertFalse(collect($this->getJson('/api/v1/purchases')->json('data'))->first()['editable']);
    }

    public function test_purchase_edit_only_by_admin_and_only_before_goods_are_used_then_return_to_supplier(): void
    {
        $admin = $this->admin();
        $salt = $this->product(['name' => 'Salt', 'sale_price' => 40]);
        $p = $this->purchase([['product_id' => $salt->id, 'quantity' => 10, 'unit_cost' => 30]]);

        $this->actingAsRole('Manager');
        $this->putJson("/api/v1/purchases/{$p['id']}", [
            'supplier_id' => $this->supplier->id, 'purchase_date' => today()->toDateString(),
            'items' => [['product_id' => $salt->id, 'quantity' => 12, 'unit_cost' => 30]],
        ])->assertStatus(422);

        Sanctum::actingAs($admin);
        $this->putJson("/api/v1/purchases/{$p['id']}", [
            'supplier_id' => $this->supplier->id, 'purchase_date' => today()->toDateString(),
            'items' => [['product_id' => $salt->id, 'quantity' => 12, 'unit_cost' => 30]],
        ])->assertOk()->assertJsonPath('data.total', '360.00');
        $this->assertSame('12.000', $salt->fresh()->stock_qty);
        $this->assertSame('1360.00', $this->supplier->fresh()->balance);

        $this->postJson('/api/v1/sales', ['items' => [['product_id' => $salt->id, 'quantity' => 1]], 'payments' => [['method' => 'cash', 'amount' => 40]]])->assertCreated();
        $this->deleteJson("/api/v1/purchases/{$p['id']}")->assertStatus(422);

        // Return 5 of the 11 left: value 150 lowers the due.
        $detail = $this->getJson("/api/v1/purchases/{$p['id']}")->json('data');
        $this->postJson("/api/v1/purchases/{$p['id']}/returns", [
            'return_date' => today()->toDateString(),
            'items' => [['purchase_item_id' => $detail['items'][0]['id'], 'quantity' => 5]],
        ])->assertCreated();
        $this->assertSame('6.000', $salt->fresh()->stock_qty);
        $this->assertSame('1210.00', $this->supplier->fresh()->balance);
    }

    public function test_stock_adjustment_shift_and_reports(): void
    {
        $this->admin();
        $egg = $this->product(['name' => 'Egg', 'sale_price' => 15]);
        $this->postJson('/api/v1/stock/adjustments', [
            'product_id' => $egg->id, 'direction' => 'in', 'quantity' => 30, 'reason' => 'opening',
            'adjustment_date' => today()->toDateString(), 'unit_cost' => 11,
        ])->assertCreated();
        $this->assertSame('30.000', $egg->fresh()->stock_qty);
        $this->postJson('/api/v1/stock/adjustments', [
            'product_id' => $egg->id, 'direction' => 'out', 'quantity' => 2, 'reason' => 'lost', 'adjustment_date' => today()->toDateString(),
        ])->assertCreated();
        $this->assertSame('28.000', $egg->fresh()->stock_qty);

        $this->postJson('/api/v1/shifts/open', ['opening_cash' => 500])->assertCreated();
        $this->postJson('/api/v1/sales', ['items' => [['product_id' => $egg->id, 'quantity' => 10]], 'payments' => [['method' => 'cash', 'amount' => 200]]])->assertCreated();
        $this->postJson('/api/v1/expense-categories', ['name' => 'Rent'])->assertCreated();
        $this->postJson('/api/v1/expenses', ['expense_category_id' => 1, 'expense_date' => today()->toDateString(), 'amount' => 20, 'payment_method' => 'cash'])->assertCreated();

        $closed = $this->postJson('/api/v1/shifts/close', ['counted_cash' => 650])->assertOk()->json('data');
        $this->assertSame('650.00', $closed['expected_cash']); // 500 + 150 cash sales

        // P&L: sales 150, cost 110, expense 20 → net 20.
        $pl = $this->getJson('/api/v1/reports/profit-loss')->assertOk()->json();
        $this->assertSame('150.00', $pl['net_sales']);
        $this->assertSame('110.00', $pl['cogs']);
        $this->assertSame('20.00', $pl['net_profit']);

        foreach (['sales', 'monthly', 'products', 'purchases', 'suppliers', 'expenses', 'customer-dues', 'waste', 'expiry', 'promos'] as $report) {
            $this->getJson("/api/v1/reports/{$report}")->assertOk();
        }
        $this->getJson('/api/v1/reports/products?by=quantity')->assertJsonPath('products.0.name', 'Egg');
        $this->getJson('/api/v1/dashboard')->assertOk()->assertJsonPath('bills_today', 1)->assertJsonPath('sales_today', '150.00')
            ->assertJsonStructure(['low_stock_items', 'payments_today' => [['method', 'label', 'bills', 'total']]]);
        $xlsx = $this->getJson('/api/v1/reports/sales?format=xlsx')->assertCreated()->json('data');
        $this->assertStringEndsWith('.xlsx', $xlsx['file_name']);
        $this->get($xlsx['download_url'])->assertOk()->assertDownload($xlsx['file_name']);
        $pdf = $this->getJson('/api/v1/reports/profit-loss?format=pdf')->assertCreated()->json('data');
        $this->assertStringStartsWith('%PDF', $this->get($pdf['download_url'])->streamedContent());
        $this->getJson('/api/v1/stock')->assertOk()->assertJsonPath('summary.products', 1);
        $this->getJson('/api/v1/stock/movements')->assertOk()->assertJsonPath('total', 3);
        $this->getJson('/api/v1/audit-logs')->assertOk();

        $this->actingAsRole('Manager');
        $this->getJson('/api/v1/reports/profit-loss')->assertForbidden();
    }

    public function test_negative_stock_setting_and_pack_barcode(): void
    {
        $this->admin();
        $juice = $this->product(['name' => 'Juice', 'sale_price' => 30]);
        $this->postJson("/api/v1/products/{$juice->id}", [
            'name' => 'Juice', 'category_id' => $juice->category_id, 'unit_id' => $this->pcs->id, 'sale_price' => 30, 'cost_price' => 0,
            'extra_barcodes' => json_encode([['barcode' => 'CARTON24', 'label' => 'Carton', 'quantity' => 24]]),
        ])->assertOk();
        $this->getJson('/api/v1/pos/scan/CARTON24')->assertOk()->assertJsonPath('data.scan_quantity', '24.000');

        $this->postJson('/api/v1/sales', ['items' => [['product_id' => $juice->id, 'quantity' => 1]], 'payments' => [['method' => 'cash', 'amount' => 30]]])
            ->assertStatus(422);
        Setting::putGroup('stock', ['allow_negative_stock' => true]);
        $this->postJson('/api/v1/sales', ['items' => [['product_id' => $juice->id, 'quantity' => 1]], 'payments' => [['method' => 'cash', 'amount' => 30]]])
            ->assertCreated();
        $this->assertSame('-1.000', $juice->fresh()->stock_qty);
    }

    public function test_pos_catalog_lists_products_by_category_in_stock_first_and_bootstrap_has_categories(): void
    {
        $this->admin();
        $drinks = $this->category('Drinks');
        $this->category('Empty shelf'); // no products: left out of the filter
        $milk = $this->product(['name' => 'Milk 1L']);
        $this->product(['name' => 'Apple juice', 'category_id' => $drinks->id]); // no stock
        $this->product(['name' => 'Old item', 'is_active' => false]);
        $yogurt = $this->product(['name' => 'Yogurt', 'track_expiry' => true]);
        $this->purchase([['product_id' => $milk->id, 'quantity' => 5, 'unit_cost' => 40]]);
        ProductBatch::create(['product_id' => $yogurt->id, 'batch_no' => 'OLD', 'expiry_date' => today()->subDay(), 'unit_cost' => 30, 'quantity_in' => 4, 'quantity_remaining' => 4, 'source' => 'opening']);
        $yogurt->increment('stock_qty', 4);

        $all = $this->getJson('/api/v1/pos/catalog')->assertOk();
        $this->assertSame(['Milk 1L', 'Yogurt', 'Apple juice'], array_column($all->json('data'), 'name'));
        $all->assertJsonPath('meta.total', 3)
            ->assertJsonPath('data.0.sellable_qty', '5.000')
            ->assertJsonPath('data.1.sellable_qty', '0.000')
            ->assertJsonPath('data.1.expired_qty', '4.000');

        $this->getJson('/api/v1/pos/catalog?category_id='.$drinks->id)->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Apple juice');
        $this->getJson('/api/v1/pos/catalog?q=yog')->assertOk()->assertJsonCount(1, 'data');

        // Search and the grid also find products by category or subcategory name; the grid filters by subcategory.
        $juice = Subcategory::create(['category_id' => $drinks->id, 'name' => 'Fruit juice']);
        Product::where('name', 'Apple juice')->update(['subcategory_id' => $juice->id]);
        $this->getJson('/api/v1/pos/products?q=drink')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.category', 'Drinks')->assertJsonPath('data.0.subcategory', 'Fruit juice');
        $this->getJson('/api/v1/pos/products?q=fruit')->assertOk()->assertJsonPath('data.0.name', 'Apple juice');
        $this->getJson('/api/v1/pos/catalog?q=grocer')->assertOk()->assertJsonPath('meta.total', 2);
        $this->getJson('/api/v1/pos/catalog?subcategory_id='.$juice->id)->assertOk()->assertJsonCount(1, 'data');

        $cats = $this->getJson('/api/v1/pos/bootstrap')->assertOk()->json('categories');
        $this->assertSame(['Drinks', 'Grocery'], array_column($cats, 'name'));
        $this->assertSame([1, 2], array_column($cats, 'products_count'));
        $this->assertSame([['id' => $juice->id, 'name' => 'Fruit juice', 'products_count' => 1]], $cats[0]['subcategories']);
        $this->assertSame([], $cats[1]['subcategories']);
    }

    public function test_product_import_from_csv(): void
    {
        $this->admin();
        $csv = "name,sku,barcode,category,subcategory,brand,description,unit,cost_price,sale_price,vat_percent,reorder_level,track_expiry\n"
            ."Sugar 1kg,SUG1,,Grocery,Sugar,Fresh,White sugar,pcs,110,125,0,10,no\n"
            ."Bad row,,,Grocery,,,,litre-x,1,2,0,0,no\n";
        $file = UploadedFile::fake()->createWithContent('products.csv', $csv);

        $this->postJson('/api/v1/products/import', ['file' => $file])->assertOk()
            ->assertJsonPath('created', 1)->assertJsonPath('errors.0.line', 3);
        $this->assertDatabaseHas('products', ['sku' => 'SUG1', 'name' => 'Sugar 1kg']);
        $this->assertDatabaseHas('subcategories', ['name' => 'Sugar']);
    }
}
