<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Phase 2–4: suppliers, customers, purchases with batches, stock, waste,
 * promo codes, sales (POS), shifts, expenses and the audit log.
 * Money is decimal(12,2); quantities are decimal(12,3) in the product's base unit.
 */
return new class extends Migration
{
    public function up(): void
    {
        // PRN-07 and every other running number: one row per prefix per day, locked while incremented.
        Schema::create('number_sequences', function (Blueprint $table) {
            $table->id();
            $table->string('key', 40)->unique();
            $table->unsignedInteger('last_number')->default(0);
        });

        // PRD-08: extra barcodes for the same product (e.g. a carton that holds 12).
        Schema::create('product_barcodes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->string('barcode', 64)->unique();
            $table->string('label', 50)->nullable();
            $table->decimal('quantity', 12, 3)->default(1);
            $table->timestamps();
        });

        Schema::create('suppliers', function (Blueprint $table) {
            $table->id();
            $table->string('name', 150);
            $table->string('company', 150)->nullable();
            $table->string('phone', 30)->nullable()->index();
            $table->string('email', 150)->nullable();
            $table->string('address', 500)->nullable();
            $table->decimal('opening_balance', 12, 2)->default(0); // what the shop owed on day one
            $table->decimal('balance', 12, 2)->default(0);         // current amount the shop owes
            $table->text('note')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->string('name', 150);
            $table->string('phone', 30)->nullable()->unique();
            $table->string('email', 150)->nullable();
            $table->string('address', 500)->nullable();
            $table->decimal('opening_due', 12, 2)->default(0);
            $table->decimal('due', 12, 2)->default(0);           // current amount the customer owes
            $table->decimal('due_limit', 12, 2)->default(0);     // 0 = no limit
            $table->text('note')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('purchases', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('supplier_id')->constrained();
            $table->date('purchase_date')->index();
            $table->string('supplier_invoice_no', 60)->nullable();
            $table->decimal('subtotal', 12, 2)->default(0);
            $table->decimal('discount', 12, 2)->default(0);
            $table->decimal('transport_cost', 12, 2)->default(0);
            $table->decimal('other_cost', 12, 2)->default(0);
            $table->decimal('total', 12, 2)->default(0);
            $table->decimal('paid', 12, 2)->default(0);
            $table->decimal('due', 12, 2)->default(0);
            $table->decimal('returned_total', 12, 2)->default(0);
            $table->string('payment_method', 30)->nullable();
            $table->text('note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('purchase_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained();
            $table->foreignId('unit_id')->constrained();                  // unit it was bought in (UNT-02)
            $table->decimal('quantity', 12, 3);                           // in the purchase unit
            $table->decimal('conversion_factor', 12, 4)->default(1);      // base units per purchase unit
            $table->decimal('base_quantity', 12, 3);                      // quantity × factor
            $table->decimal('unit_cost', 12, 2);                          // per purchase unit, as invoiced
            $table->decimal('line_total', 12, 2);
            $table->decimal('landed_cost', 12, 4);                        // per base unit, discount/transport spread in
            $table->decimal('new_sale_price', 12, 2)->nullable();
            $table->string('batch_no', 60)->nullable();
            $table->date('mfg_date')->nullable();
            $table->date('expiry_date')->nullable();
            $table->decimal('returned_quantity', 12, 3)->default(0);      // base units
            $table->timestamps();
        });

        Schema::create('product_batches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('purchase_item_id')->nullable()->constrained()->nullOnDelete();
            $table->string('batch_no', 60)->nullable();
            $table->date('mfg_date')->nullable();
            $table->date('expiry_date')->nullable()->index();
            $table->decimal('unit_cost', 12, 4)->default(0);
            $table->decimal('quantity_in', 12, 3)->default(0);
            $table->decimal('quantity_remaining', 12, 3)->default(0);
            $table->string('source', 20)->default('purchase'); // purchase | adjustment | opening | return
            $table->timestamps();
            $table->index(['product_id', 'quantity_remaining']);
        });

        // INV-02: every change to stock, signed (+ in, − out).
        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained()->cascadeOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('product_batches')->nullOnDelete();
            $table->string('type', 20)->index(); // purchase, purchase_return, sale, sale_return, sale_void, adjustment, waste, purchase_edit
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 12, 4)->default(0);
            $table->decimal('balance_after', 12, 3)->default(0);
            $table->nullableMorphs('reference');
            $table->string('reference_no', 40)->nullable();
            $table->string('note', 500)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('created_at')->useCurrent()->index();
        });

        Schema::create('supplier_payments', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('supplier_id')->constrained();
            $table->foreignId('purchase_id')->nullable()->constrained()->nullOnDelete();
            $table->date('payment_date')->index();
            $table->decimal('amount', 12, 2);
            $table->string('method', 30);
            $table->string('transaction_ref', 100)->nullable();
            $table->text('note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('purchase_returns', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('purchase_id')->constrained();
            $table->foreignId('supplier_id')->constrained();
            $table->date('return_date')->index();
            $table->decimal('total', 12, 2);
            $table->decimal('cash_received', 12, 2)->default(0); // the rest reduces what the shop owes
            $table->text('note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('purchase_return_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_return_id')->constrained()->cascadeOnDelete();
            $table->foreignId('purchase_item_id')->constrained();
            $table->foreignId('product_id')->constrained();
            $table->foreignId('batch_id')->nullable()->constrained('product_batches')->nullOnDelete();
            $table->decimal('quantity', 12, 3); // base units
            $table->decimal('unit_cost', 12, 4);
            $table->decimal('total', 12, 2);
        });

        // INV-03: counting differences and lost goods (damaged/expired goes to wastes).
        Schema::create('stock_adjustments', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('product_id')->constrained();
            $table->foreignId('batch_id')->nullable()->constrained('product_batches')->nullOnDelete();
            $table->date('adjustment_date')->index();
            $table->decimal('quantity', 12, 3); // signed
            $table->decimal('unit_cost', 12, 4)->default(0);
            $table->string('reason', 30); // count_difference | lost | found | opening | other
            $table->text('note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('wastes', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('product_id')->constrained();
            $table->foreignId('batch_id')->nullable()->constrained('product_batches')->nullOnDelete();
            $table->date('waste_date')->index();
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 12, 4);
            $table->decimal('total_cost', 12, 2);
            $table->string('reason', 20)->index(); // expired | damaged | rotten | broken | other
            $table->text('note')->nullable();
            $table->string('image')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('promo_codes', function (Blueprint $table) {
            $table->id();
            $table->string('code', 40)->unique();
            $table->string('description', 255)->nullable();
            $table->string('type', 10); // percent | fixed
            $table->decimal('value', 12, 2);
            $table->decimal('max_discount', 12, 2)->nullable();
            $table->decimal('min_amount', 12, 2)->default(0);
            $table->string('applies_to', 10)->default('all'); // all | category | product
            $table->json('category_ids')->nullable();
            $table->json('product_ids')->nullable();
            $table->dateTime('starts_at')->nullable();
            $table->dateTime('ends_at')->nullable();
            $table->unsignedInteger('usage_limit')->nullable();
            $table->unsignedInteger('per_customer_limit')->nullable();
            $table->unsignedInteger('used_count')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // POS-12: a cashier's drawer from opening to closing.
        Schema::create('shifts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained();
            $table->dateTime('opened_at');
            $table->dateTime('closed_at')->nullable();
            $table->decimal('opening_cash', 12, 2)->default(0);
            $table->decimal('expected_cash', 12, 2)->nullable();
            $table->decimal('counted_cash', 12, 2)->nullable();
            $table->decimal('difference', 12, 2)->nullable();
            $table->text('note')->nullable();
            $table->timestamps();
        });

        Schema::create('sales', function (Blueprint $table) {
            $table->id();
            $table->string('invoice_no', 40)->unique();
            $table->foreignId('customer_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->constrained(); // cashier
            $table->foreignId('shift_id')->nullable()->constrained()->nullOnDelete();
            $table->dateTime('sold_at')->index();
            $table->decimal('subtotal', 12, 2);              // Σ line totals before bill discount, excl. VAT
            $table->decimal('item_discount', 12, 2)->default(0);
            $table->decimal('bill_discount', 12, 2)->default(0);
            $table->foreignId('promo_code_id')->nullable()->constrained()->nullOnDelete();
            $table->string('promo_code', 40)->nullable();
            $table->decimal('promo_discount', 12, 2)->default(0);
            $table->decimal('vat_total', 12, 2)->default(0);
            $table->decimal('rounding', 12, 2)->default(0);
            $table->decimal('total', 12, 2);
            $table->decimal('paid', 12, 2)->default(0);       // kept after change is given back
            $table->decimal('tendered', 12, 2)->default(0);
            $table->decimal('change', 12, 2)->default(0);
            $table->decimal('due', 12, 2)->default(0);
            $table->decimal('cost_total', 12, 2)->default(0);
            $table->decimal('returned_total', 12, 2)->default(0);
            $table->string('status', 20)->default('completed')->index(); // completed | partially_returned | returned | voided
            $table->string('void_reason', 255)->nullable();
            $table->foreignId('voided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('voided_at')->nullable();
            $table->unsignedInteger('print_count')->default(0);
            $table->text('note')->nullable();
            $table->timestamps();
        });

        Schema::create('sale_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sale_id')->constrained()->cascadeOnDelete();
            $table->foreignId('product_id')->constrained();
            $table->string('product_name', 200);
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_price', 12, 2);
            $table->decimal('discount', 12, 2)->default(0);         // line discount amount
            $table->decimal('bill_discount_share', 12, 2)->default(0); // bill + promo discount spread over lines
            $table->decimal('vat_percent', 5, 2)->default(0);
            $table->decimal('vat_amount', 12, 2)->default(0);
            $table->decimal('line_total', 12, 2);                   // qty × price − line discount
            $table->decimal('cost_price', 12, 4)->default(0);       // per unit at the time of sale (RPT-05)
            $table->decimal('cost_total', 12, 2)->default(0);
            $table->decimal('returned_quantity', 12, 3)->default(0);
        });

        // EXY-03: which batches each sold line came from, so returns go back to them.
        Schema::create('sale_item_batches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sale_item_id')->constrained()->cascadeOnDelete();
            $table->foreignId('batch_id')->nullable()->constrained('product_batches')->nullOnDelete();
            $table->decimal('quantity', 12, 3);
            $table->decimal('unit_cost', 12, 4);
            $table->decimal('returned_quantity', 12, 3)->default(0);
        });

        Schema::create('sale_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sale_id')->constrained()->cascadeOnDelete();
            $table->string('method', 30)->index();
            $table->decimal('amount', 12, 2);
            $table->string('transaction_ref', 100)->nullable();
            $table->timestamp('created_at')->useCurrent();
        });

        Schema::create('sale_returns', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('sale_id')->constrained();
            $table->foreignId('shift_id')->nullable()->constrained()->nullOnDelete();
            $table->dateTime('returned_at')->index();
            $table->decimal('total', 12, 2);
            $table->decimal('cost_total', 12, 2)->default(0);
            $table->decimal('due_reduced', 12, 2)->default(0);
            $table->decimal('refund_amount', 12, 2)->default(0);
            $table->string('refund_method', 30)->nullable();
            $table->string('reason', 255)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('sale_return_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sale_return_id')->constrained()->cascadeOnDelete();
            $table->foreignId('sale_item_id')->constrained();
            $table->foreignId('product_id')->constrained();
            $table->decimal('quantity', 12, 3);
            $table->decimal('amount', 12, 2);
            $table->decimal('cost_total', 12, 2)->default(0);
        });

        // PAY-05: money a customer pays against what they owe.
        Schema::create('customer_payments', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('customer_id')->constrained();
            $table->foreignId('shift_id')->nullable()->constrained()->nullOnDelete();
            $table->date('payment_date')->index();
            $table->decimal('amount', 12, 2);
            $table->string('method', 30);
            $table->string('transaction_ref', 100)->nullable();
            $table->text('note')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('expense_categories', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100)->unique();
            $table->string('description', 255)->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->string('reference_no', 40)->unique();
            $table->foreignId('expense_category_id')->constrained();
            $table->date('expense_date')->index();
            $table->decimal('amount', 12, 2);
            $table->string('payment_method', 30);
            $table->string('paid_to', 150)->nullable();
            $table->text('note')->nullable();
            $table->string('attachment')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        // AUTH-06
        Schema::create('audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action', 50)->index();
            $table->nullableMorphs('subject');
            $table->string('description', 500);
            $table->json('properties')->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamp('created_at')->useCurrent()->index();
        });
    }

    public function down(): void
    {
        foreach ([
            'audit_logs', 'expenses', 'expense_categories', 'customer_payments', 'sale_return_items', 'sale_returns',
            'sale_payments', 'sale_item_batches', 'sale_items', 'sales', 'shifts', 'promo_codes', 'wastes',
            'stock_adjustments', 'purchase_return_items', 'purchase_returns', 'supplier_payments', 'stock_movements',
            'product_batches', 'purchase_items', 'purchases', 'customers', 'suppliers', 'product_barcodes', 'number_sequences',
        ] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
