<?php

use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\AuthController;
use App\Http\Controllers\Api\V1\BackupController;
use App\Http\Controllers\Api\V1\CategoryController;
use App\Http\Controllers\Api\V1\CustomerController;
use App\Http\Controllers\Api\V1\ExpenseCategoryController;
use App\Http\Controllers\Api\V1\ExpenseController;
use App\Http\Controllers\Api\V1\ExportFileController;
use App\Http\Controllers\Api\V1\ProductController;
use App\Http\Controllers\Api\V1\ProductImportController;
use App\Http\Controllers\Api\V1\PromoCodeController;
use App\Http\Controllers\Api\V1\PurchaseController;
use App\Http\Controllers\Api\V1\ReportController;
use App\Http\Controllers\Api\V1\RoleController;
use App\Http\Controllers\Api\V1\SaleController;
use App\Http\Controllers\Api\V1\SettingController;
use App\Http\Controllers\Api\V1\ShiftController;
use App\Http\Controllers\Api\V1\StockController;
use App\Http\Controllers\Api\V1\SubcategoryController;
use App\Http\Controllers\Api\V1\SupplierController;
use App\Http\Controllers\Api\V1\UnitController;
use App\Http\Controllers\Api\V1\UserController;
use App\Http\Controllers\Api\V1\WasteController;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;

/*
 * Every module follows the same pattern (DEVELOPMENT.md):
 *   GET    /{module}          list (search, filters, sort, page, per_page)   <module>.view
 *   GET    /{module}/export   xlsx | pdf | csv of the same list (?format=)   <module>.export
 *   POST   /{module}          create                                         <module>.create
 *   GET    /{module}/{id}     show                                           <module>.view
 *   PUT    /{module}/{id}     update                                         <module>.edit
 *   DELETE /{module}/{id}     delete, or 422 when in use                     <module>.delete
 */
$crudRoutes = function (string $uri, string $controller, string $permission, string $viewPermission = ''): void {
    $param = Str::singular(str_replace('-', '_', $uri));
    $param = Str::camel($param);
    $view = $viewPermission ?: "{$permission}.view";
    Route::get($uri, [$controller, 'index'])->middleware("permission:{$view}");
    Route::get("{$uri}/export", [$controller, 'export'])->middleware("permission:{$permission}.export");
    Route::post($uri, [$controller, 'store'])->middleware("permission:{$permission}.create");
    Route::get("{$uri}/{{$param}}", [$controller, 'show'])->middleware("permission:{$view}");
    Route::put("{$uri}/{{$param}}", [$controller, 'update'])->middleware("permission:{$permission}.edit");
    Route::delete("{$uri}/{{$param}}", [$controller, 'destroy'])->middleware("permission:{$permission}.delete");
};

Route::prefix('v1')->group(function () use ($crudRoutes) {
    Route::post('auth/login', [AuthController::class, 'login']);
    // The login page shows the shop's name and logo before anyone signs in; nothing else is public.
    Route::get('branding', [SettingController::class, 'branding']);

    // CMN-03: the browser downloads a stored export through a signed link that expires in 30 minutes.
    Route::get('exports/{exportFile}/download', [ExportFileController::class, 'download'])
        ->middleware('signed:relative')->name('exports.download');

    Route::middleware(['auth:sanctum', 'active'])->group(function () use ($crudRoutes) {
        Route::get('auth/me', [AuthController::class, 'me']);
        Route::get('exports', [ExportFileController::class, 'index']);
        Route::delete('exports/{exportFile}', [ExportFileController::class, 'destroy']);
        Route::post('auth/logout', [AuthController::class, 'logout']);

        // Display settings (currency, decimals, date format) are needed by every screen.
        Route::get('settings', [SettingController::class, 'index']);
        Route::put('settings/{group}', [SettingController::class, 'update'])->middleware('permission:settings.update');
        Route::post('settings/company/logo', [SettingController::class, 'uploadLogo'])->middleware('permission:settings.update');

        // SET-07
        Route::middleware('permission:settings.backup')->group(function () {
            Route::get('backups', [BackupController::class, 'index']);
            Route::post('backups', [BackupController::class, 'store']);
            Route::post('backups/upload', [BackupController::class, 'upload']);
            Route::get('backups/{name}/download', [BackupController::class, 'download']);
            Route::post('backups/{name}/restore', [BackupController::class, 'restore']);
            Route::delete('backups/{name}', [BackupController::class, 'destroy']);
        });

        Route::get('audit-logs', [AuditLogController::class, 'index'])->middleware('permission:audit_logs.view');
        Route::get('audit-logs/export', [AuditLogController::class, 'export'])->middleware('permission:audit_logs.export');

        Route::get('permissions', [RoleController::class, 'permissions'])->middleware('permission:roles.view');
        Route::get('roles', [RoleController::class, 'index'])->middleware('permission:roles.view|users.view');
        Route::post('roles', [RoleController::class, 'store'])->middleware('permission:roles.create');
        Route::put('roles/{role}', [RoleController::class, 'update'])->middleware('permission:roles.edit');
        Route::delete('roles/{role}', [RoleController::class, 'destroy'])->middleware('permission:roles.delete');

        $crudRoutes('users', UserController::class, 'users');
        $crudRoutes('units', UnitController::class, 'units', 'units.view|products.view|purchases.view');
        $crudRoutes('categories', CategoryController::class, 'categories', 'categories.view|products.view|promo_codes.view|reports.view');
        Route::post('categories/{category}', [CategoryController::class, 'update'])->middleware('permission:categories.edit'); // update with a picture (multipart)
        $crudRoutes('subcategories', SubcategoryController::class, 'subcategories', 'subcategories.view|products.view');

        // Products (PRD-01..08)
        Route::get('products/barcode/{code}', [ProductController::class, 'findByBarcode'])->middleware('permission:products.view|pos.access|purchases.create');
        Route::get('products/import/template', [ProductImportController::class, 'template'])->middleware('permission:products.import');
        Route::post('products/import', [ProductImportController::class, 'import'])->middleware('permission:products.import');
        $crudRoutes('products', ProductController::class, 'products', 'products.view|purchases.create|wastes.create|stock.adjust|promo_codes.create');
        Route::post('products/{product}', [ProductController::class, 'update'])->middleware('permission:products.edit');

        // Suppliers (SUP-01..03, PAY-06)
        $crudRoutes('suppliers', SupplierController::class, 'suppliers', 'suppliers.view|purchases.create');
        Route::get('suppliers/{supplier}/ledger', [SupplierController::class, 'ledger'])->middleware('permission:suppliers.view');
        Route::get('suppliers/{supplier}/payments', [SupplierController::class, 'payments'])->middleware('permission:suppliers.view');
        Route::post('suppliers/{supplier}/payments', [SupplierController::class, 'pay'])->middleware('permission:suppliers.pay');

        // Customers (POS-07, PAY-05)
        $crudRoutes('customers', CustomerController::class, 'customers', 'customers.view|pos.access');
        Route::get('customers/{customer}/ledger', [CustomerController::class, 'ledger'])->middleware('permission:customers.view');
        Route::get('customers/{customer}/payments', [CustomerController::class, 'payments'])->middleware('permission:customers.view');
        Route::post('customers/{customer}/payments', [CustomerController::class, 'collect'])->middleware('permission:customers.collect_due');

        // Purchases (PUR-01..08)
        Route::get('purchase-returns', [PurchaseController::class, 'returns'])->middleware('permission:purchases.view');
        $crudRoutes('purchases', PurchaseController::class, 'purchases');
        Route::post('purchases/{purchase}/returns', [PurchaseController::class, 'storeReturn'])->middleware('permission:purchases.return');

        // Stock (INV-02..05, EXY-05)
        Route::get('stock', [StockController::class, 'index'])->middleware('permission:stock.view');
        Route::get('stock/export', [StockController::class, 'export'])->middleware('permission:stock.export');
        Route::get('stock/options', [StockController::class, 'options'])->middleware('permission:stock.view|stock.adjust');
        Route::get('stock/movements', [StockController::class, 'movements'])->middleware('permission:stock.view');
        Route::get('stock/batches', [StockController::class, 'batches'])->middleware('permission:stock.view|wastes.create');
        Route::get('stock/adjustments', [StockController::class, 'adjustments'])->middleware('permission:stock.view');
        Route::post('stock/adjustments', [StockController::class, 'adjust'])->middleware('permission:stock.adjust');

        // Waste (WST-01..04)
        Route::get('wastes/reasons', [WasteController::class, 'reasons'])->middleware('permission:wastes.view|wastes.create');
        Route::post('batches/{batch}/waste', [WasteController::class, 'wasteExpiredBatch'])->middleware('permission:wastes.create');
        $crudRoutes('wastes', WasteController::class, 'wastes');

        // Promo codes (PRM-01..05)
        Route::post('promo-codes/check', [PromoCodeController::class, 'check'])->middleware('permission:pos.access');
        $crudRoutes('promo-codes', PromoCodeController::class, 'promo_codes');

        // POS & sales (POS-01..12, PAY-01..05, PRN-*)
        Route::middleware('permission:pos.access')->group(function () {
            Route::get('pos/bootstrap', [SaleController::class, 'posBootstrap']);
            Route::get('pos/products', [SaleController::class, 'searchProducts']);
            Route::get('pos/catalog', [SaleController::class, 'catalog']);
            Route::get('pos/scan/{code}', [SaleController::class, 'scan']);
            Route::post('pos/preview', [SaleController::class, 'preview']);
            Route::post('sales', [SaleController::class, 'store']);
            Route::get('shifts/current', [ShiftController::class, 'current']);
            Route::post('shifts/open', [ShiftController::class, 'open']);
            Route::post('shifts/close', [ShiftController::class, 'close']);
        });
        Route::get('sales', [SaleController::class, 'index'])->middleware('permission:sales.view');
        Route::get('sales/export', [SaleController::class, 'export'])->middleware('permission:sales.export');
        Route::get('sales/invoice/{invoiceNo}', [SaleController::class, 'findByInvoice'])->middleware('permission:sales.return');
        Route::get('sales/{sale}', [SaleController::class, 'show'])->middleware('permission:sales.view|pos.access');
        Route::post('sales/{sale}/reprint', [SaleController::class, 'reprint'])->middleware('permission:sales.view|pos.access');
        Route::post('sales/{sale}/returns', [SaleController::class, 'storeReturn'])->middleware('permission:sales.return');
        Route::post('sales/{sale}/void', [SaleController::class, 'void'])->middleware('permission:sales.void');
        Route::get('sale-returns', [SaleController::class, 'returns'])->middleware('permission:sales.view');
        Route::get('sale-returns/{saleReturn}', [SaleController::class, 'showReturn'])->middleware('permission:sales.view|sales.return');
        Route::get('shifts', [ShiftController::class, 'index'])->middleware('permission:shifts.view');
        Route::get('shifts/export', [ShiftController::class, 'export'])->middleware('permission:shifts.export');
        Route::get('shifts/{shift}', [ShiftController::class, 'show'])->middleware('permission:shifts.view|pos.access');

        // Expenses (EXP-01..03)
        $crudRoutes('expense-categories', ExpenseCategoryController::class, 'expenses');
        $crudRoutes('expenses', ExpenseController::class, 'expenses');
        Route::post('expenses/{expense}', [ExpenseController::class, 'update'])->middleware('permission:expenses.edit');

        // Reports (RPT-01..13) and dashboard (DSH-01)
        Route::get('dashboard', [ReportController::class, 'dashboard']);
        Route::middleware('permission:reports.view')->prefix('reports')->group(function () {
            Route::get('sales', [ReportController::class, 'sales']);
            Route::get('monthly', [ReportController::class, 'monthly']);
            Route::get('products', [ReportController::class, 'products']);
            Route::get('profit-loss', [ReportController::class, 'profitLoss']);
            Route::get('purchases', [ReportController::class, 'purchases']);
            Route::get('suppliers', [ReportController::class, 'suppliers']);
            Route::get('expenses', [ReportController::class, 'expenses']);
            Route::get('customer-dues', [ReportController::class, 'customerDues']);
            Route::get('waste', [ReportController::class, 'waste']);
            Route::get('expiry', [ReportController::class, 'expiry']);
            Route::get('promos', [ReportController::class, 'promos']);
        });
    });
});
