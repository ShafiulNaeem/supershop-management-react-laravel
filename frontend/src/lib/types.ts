export interface Paginated<T> {
  data: T[]
  // Laravel paginator (plain) and API resource collections (meta) use different shapes.
  current_page?: number
  last_page?: number
  total?: number
  from?: number | null
  to?: number | null
  meta?: { current_page: number; last_page: number; total: number; from: number | null; to: number | null }
  /** Totals over every matching row (not just this page), when the list provides them. */
  summary?: Record<string, string | number | null>
}

export interface Settings {
  company: {
    name: string
    logo: string | null
    address: string
    phone: string
    email: string
    vat_number: string
    trade_license: string
  }
  currency: { name: string; code: string; symbol: string; position: 'before' | 'after'; thousand_separator: string }
  datetime: { timezone: string; date_format: string; time_format: '12' | '24' }
  decimal: { price_decimals: number; qty_decimals: number; rounding: string }
  invoice: { prefix: string; footer: string; paper_size: string; print_logo: boolean }
  stock: {
    default_vat_percent: number
    allow_negative_stock: boolean
    costing_method: string
    near_expiry_days: number
  }
  pos: {
    max_discount_percent: number
    allow_due_sale: boolean
    require_shift: boolean
    auto_print: boolean
    payment_methods: PaymentMethod[]
  }
  backup: { daily: boolean; time: string; keep: number }
}

export interface PaymentMethod {
  key: string
  label: string
  needs_reference: boolean
}

export interface SessionUser {
  id: number
  name: string
  email: string
  phone: string | null
  roles: string[]
}

export interface Unit {
  id: number
  name: string
  short_name: string
  allow_decimal: boolean
  base_unit_id: number | null
  base_unit?: { id: number; name: string; short_name: string } | null
  conversion_factor: string
  products_count?: number
  is_active: boolean
}

export interface Category {
  id: number
  name: string
  image_url?: string | null
  is_active: boolean
  products_count?: number
  subcategories_count?: number
}

export interface Subcategory {
  id: number
  name: string
  category_id: number
  category?: { id: number; name: string }
  products_count?: number
  is_active: boolean
}

export interface Product {
  id: number
  name: string
  sku: string
  barcode: string
  brand: string | null
  description: string | null
  category?: { id: number; name: string }
  subcategory?: { id: number; name: string } | null
  unit?: { id: number; name: string; short_name: string; allow_decimal: boolean }
  category_id: number
  subcategory_id: number | null
  unit_id: number
  cost_price?: string
  margin_amount?: string
  margin_percent?: string | null
  sale_price: string
  vat_percent: string
  reorder_level: string
  stock_qty: string
  is_low_stock: boolean
  is_out_of_stock: boolean
  track_expiry: boolean
  image_url: string | null
  is_active: boolean
  extra_barcodes?: { barcode: string; label: string | null; quantity: string }[]
  batches?: {
    id: number
    batch_no: string | null
    mfg_date: string | null
    expiry_date: string | null
    quantity_remaining: string
    unit_cost: string | null
    is_expired: boolean
    source: string
    created_at: string
  }[]
  price_history?: {
    old_cost_price: string
    new_cost_price: string
    old_sale_price: string
    new_sale_price: string
    source: string
    changed_by: string | null
    created_at: string
  }[]
}

export interface StaffUser {
  id: number
  name: string
  email: string
  phone: string | null
  role: string | null
  is_active: boolean
  created_at: string
}

export interface Role {
  id: number
  name: string
  is_admin: boolean
  users_count: number
  permissions: string[]
}

export interface PermissionModule {
  module: string
  label: string
  permissions: { name: string; action: string; label: string }[]
}

export interface Supplier {
  id: number
  name: string
  company: string | null
  phone: string | null
  email: string | null
  address: string | null
  opening_balance: string
  balance: string
  note: string | null
  is_active: boolean
  purchases_count?: number
  purchases_sum_total?: string | null
  payments_sum_amount?: string | null
  returns_sum_total?: string | null
}

export interface Customer {
  id: number
  name: string
  phone: string | null
  email: string | null
  address: string | null
  opening_due: string
  due: string
  due_limit: string
  note: string | null
  is_active: boolean
  sales_count?: number
  sales_sum_total?: string | null
  payments_sum_amount?: string | null
}

export interface LedgerRow {
  date: string | null
  type: string
  reference: string
  description: string
  debit: string
  credit: string
  balance: string
}

export interface PurchaseItem {
  id: number
  product: { id: number; name: string; sku: string; barcode: string; track_expiry: boolean }
  base_unit: string | null
  unit: { id: number; name: string; short_name: string } | null
  unit_id: number
  quantity: string
  conversion_factor: string
  base_quantity: string
  unit_cost: string
  line_total: string
  landed_cost: string | null
  new_sale_price: string | null
  batch_no: string | null
  mfg_date: string | null
  expiry_date: string | null
  returned_quantity: string
  returnable_quantity: string
}

export interface Purchase {
  id: number
  reference_no: string
  supplier_id: number
  supplier?: { id: number; name: string; company?: string | null; phone?: string | null; balance?: string }
  creator?: { id: number; name: string } | null
  purchase_date: string
  supplier_invoice_no: string | null
  subtotal: string
  discount: string
  transport_cost: string
  other_cost: string
  total: string
  paid: string
  due: string
  returned_total: string
  payment_method: string | null
  note: string | null
  items_count?: number
  created_at: string
  /** Whether an Admin can still change or delete it (no goods sold, used or returned yet). */
  editable?: boolean
  not_editable_reason?: string | null
}

export interface PurchaseDetail extends Purchase {
  items: PurchaseItem[]
  payments: { id: number; reference_no: string; payment_date: string; amount: string; method: string; transaction_ref: string | null }[]
  returns: { id: number; reference_no: string; return_date: string; total: string; cash_received: string; items: { product: { name: string }; quantity: string; total: string }[] }[]
  editable: boolean
  not_editable_reason: string | null
}

export interface SaleLine {
  id: number
  product_id: number
  name: string
  quantity: string
  unit_price: string
  discount: string
  vat_percent: string
  vat_amount: string
  line_total: string
  paid_value: string
  returned_quantity: string
  cost_total: string | null
}

export interface Invoice {
  id: number
  invoice_no: string
  sold_at: string
  status: 'completed' | 'partially_returned' | 'returned' | 'voided'
  reprint: boolean
  print_count: number
  customer: { id: number; name: string; phone: string | null; due: string } | null
  cashier: string | null
  items: SaleLine[]
  subtotal: string
  item_discount: string
  bill_discount: string
  promo_code: string | null
  promo_discount: string
  vat_total: string
  rounding: string
  total: string
  tendered: string
  paid: string
  change: string
  due: string
  returned_total: string
  cost_total: string | null
  payments: { method: string; label: string; amount: string; transaction_ref: string | null }[]
  returns: { id: number; reference_no: string; returned_at: string; total: string; refund_amount: string; due_reduced: string; refund_method: string | null; reason: string | null }[]
  void_reason: string | null
  voided_by: string | null
  voided_at: string | null
  note: string | null
}

export interface ReturnReceipt {
  id: number
  reference_no: string
  invoice_no: string
  sale_id: number
  customer: { name: string; phone: string | null } | null
  returned_at: string
  items: { name: string; quantity: string; amount: string }[]
  total: string
  due_reduced: string
  refund_amount: string
  refund_method: string | null
  reason: string | null
  cashier: string | null
}

export interface SaleRow {
  id: number
  invoice_no: string
  sold_at: string
  customer: { id: number; name: string; phone: string | null } | null
  cashier: { id: number; name: string } | null
  payments: { method: string; amount: string }[]
  items_count: number
  total: string
  due: string
  returned_total: string
  status: Invoice['status']
  promo_code: string | null
}

export interface PosProduct {
  id: number
  name: string
  sku: string
  barcode: string
  category_id: number
  category: string | null
  subcategory_id: number | null
  subcategory: string | null
  sale_price: string
  vat_percent: string
  unit: string | null
  allow_decimal: boolean
  stock_qty: string
  sellable_qty: string
  expired_qty: string
  image_url: string | null
  scan_quantity?: string
}

export interface ShiftSummary {
  id: number
  user: { id: number; name: string } | null
  opened_at: string
  closed_at: string | null
  is_open: boolean
  opening_cash: string
  bills: number
  sales_total: string
  due_given: string
  methods: { method: string; label: string; sales: string; due_collected: string; refunds: string }[]
  expected_cash: string
  counted_cash: string | null
  difference: string | null
  note: string | null
}

export interface PromoCode {
  id: number
  code: string
  description: string | null
  type: 'percent' | 'fixed'
  value: string
  max_discount: string | null
  min_amount: string
  applies_to: 'all' | 'category' | 'product'
  category_ids: number[] | null
  product_ids: number[] | null
  starts_at: string | null
  ends_at: string | null
  usage_limit: number | null
  per_customer_limit: number | null
  used_count: number
  is_active: boolean
  sales_sum_promo_discount?: string | null
}

export interface Expense {
  id: number
  reference_no: string
  expense_category_id: number
  category?: { id: number; name: string }
  expense_date: string
  amount: string
  payment_method: string
  paid_to: string | null
  note: string | null
  attachment_url: string | null
  creator?: { id: number; name: string } | null
}

export interface ExpenseCategory {
  id: number
  name: string
  description: string | null
  is_active: boolean
  expenses_count?: number
  expenses_sum_amount?: string | null
}

export interface Batch {
  id: number
  product: { id: number; name: string; sku: string }
  unit: string | null
  batch_no: string | null
  mfg_date: string | null
  expiry_date: string | null
  days_left: number | null
  is_expired: boolean
  quantity_remaining: string
  unit_cost: string | null
  value: string | null
  source: string
}
