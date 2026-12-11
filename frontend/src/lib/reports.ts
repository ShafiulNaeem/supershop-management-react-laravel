/** Every report the Reports page offers; the sidebar lists the same ones. */
export interface ReportDef {
  key: string
  label: string
  hint: string
  permission?: string
  range?: 'day' | 'month' | 'none'
}

export const REPORTS: ReportDef[] = [
  { key: 'sales', label: 'Daily sales', hint: 'Bills, payment methods and cashiers for any days', range: 'day' },
  { key: 'monthly', label: 'Monthly & yearly', hint: 'Sales by day of a month, and by month of a year', range: 'none' },
  { key: 'products', label: 'Best selling products', hint: 'Top products by quantity, revenue or profit' },
  { key: 'profit-loss', label: 'Profit & loss', hint: 'Sales − cost − expenses − waste', permission: 'reports.view_profit' },
  { key: 'purchases', label: 'Purchases', hint: 'What you bought, by supplier' },
  { key: 'suppliers', label: 'Supplier balances', hint: 'Owed before, bought, paid, owed after' },
  { key: 'expenses', label: 'Expenses', hint: 'Spending by category and month' },
  { key: 'customer-dues', label: 'Customer dues', hint: 'Who owes the shop money', range: 'none' },
  { key: 'waste', label: 'Waste & loss', hint: 'Damaged, expired and lost goods' },
  { key: 'expiry', label: 'Expiry', hint: 'Goods expired or expiring soon', range: 'none' },
  { key: 'promos', label: 'Promo codes', hint: 'How each code performed' },
]
