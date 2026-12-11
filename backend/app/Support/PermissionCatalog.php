<?php

namespace App\Support;

/**
 * The single list of permissions (SRS AUTH-04), named "<module>.<action>".
 * Labels are what the role screen shows, so they are written for shop staff.
 */
class PermissionCatalog
{
    private const CRUD = ['view', 'create', 'edit', 'delete', 'export'];

    /** @return array<string, array{label: string, actions: list<string>}> */
    public static function modules(): array
    {
        return [
            'pos' => ['label' => 'Sell at the counter (POS)', 'actions' => ['access']],
            'sales' => ['label' => 'Sales & invoices', 'actions' => ['view', 'export', 'return', 'void', 'discount_over_limit']],
            'customers' => ['label' => 'Customers', 'actions' => [...self::CRUD, 'collect_due']],
            'products' => ['label' => 'Products', 'actions' => [...self::CRUD, 'import', 'change_price', 'view_cost']],
            'categories' => ['label' => 'Categories', 'actions' => self::CRUD],
            'subcategories' => ['label' => 'Subcategories', 'actions' => self::CRUD],
            'units' => ['label' => 'Units', 'actions' => self::CRUD],
            'suppliers' => ['label' => 'Suppliers', 'actions' => [...self::CRUD, 'pay']],
            'purchases' => ['label' => 'Purchases', 'actions' => [...self::CRUD, 'return']],
            'stock' => ['label' => 'Stock', 'actions' => ['view', 'adjust', 'export']],
            'wastes' => ['label' => 'Waste (damaged / expired goods)', 'actions' => self::CRUD],
            'promo_codes' => ['label' => 'Promo codes', 'actions' => self::CRUD],
            'expenses' => ['label' => 'Expenses', 'actions' => self::CRUD],
            'shifts' => ['label' => 'Cash register shifts', 'actions' => ['view', 'export']],
            'reports' => ['label' => 'Reports', 'actions' => ['view', 'export', 'view_profit']],
            'users' => ['label' => 'Staff accounts', 'actions' => self::CRUD],
            'roles' => ['label' => 'Roles & permissions', 'actions' => ['view', 'create', 'edit', 'delete']],
            'settings' => ['label' => 'Shop settings', 'actions' => ['view', 'update', 'backup']],
            'audit_logs' => ['label' => 'Activity log', 'actions' => ['view', 'export']],
        ];
    }

    /** @return array<string, string> */
    public static function actionLabels(): array
    {
        return [
            'access' => 'Use',
            'view' => 'See',
            'create' => 'Add',
            'edit' => 'Edit',
            'delete' => 'Delete',
            'export' => 'Download (Excel/CSV/PDF)',
            'update' => 'Change',
            'return' => 'Take returns',
            'void' => 'Cancel a sale',
            'discount_over_limit' => 'Give extra discount',
            'change_price' => 'Change selling price',
            'view_cost' => 'See buying price & margin',
            'adjust' => 'Correct stock count',
            'view_profit' => 'See profit & loss',
            'pay' => 'Pay suppliers',
            'collect_due' => 'Collect customer dues',
            'import' => 'Import from Excel/CSV',
            'backup' => 'Back up & restore data',
        ];
    }

    /** @return list<string> */
    public static function names(): array
    {
        $names = [];
        foreach (self::modules() as $module => $def) {
            foreach ($def['actions'] as $action) {
                $names[] = "{$module}.{$action}";
            }
        }

        return $names;
    }

    /**
     * Default permissions per built-in role. Admin is not listed: it passes every check.
     *
     * @return array<string, list<string>>
     */
    public static function defaultRoles(): array
    {
        $manager = array_values(array_filter(
            self::names(),
            fn (string $name) => ! str_starts_with($name, 'users.')
                && ! str_starts_with($name, 'roles.')
                && ! str_starts_with($name, 'audit_logs.')
                && $name !== 'settings.update'
                && $name !== 'settings.backup'
                && $name !== 'reports.view_profit',
        ));

        return [
            'Manager' => $manager,
            'Cashier' => [
                'pos.access', 'sales.view', 'products.view', 'customers.view', 'customers.create', 'customers.collect_due',
            ],
        ];
    }
}
