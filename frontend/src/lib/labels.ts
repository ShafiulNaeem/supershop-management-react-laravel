import type { SaleRow } from '@/lib/types'

export const SALE_STATUS: Record<SaleRow['status'], { label: string; tone: 'green' | 'amber' | 'red' | 'grey' }> = {
  completed: { label: 'Completed', tone: 'green' },
  partially_returned: { label: 'Part returned', tone: 'amber' },
  returned: { label: 'Returned', tone: 'grey' },
  voided: { label: 'Cancelled', tone: 'red' },
}

export const WASTE_REASONS: Record<string, string> = { expired: 'Expired', damaged: 'Damaged', rotten: 'Rotten', broken: 'Broken', other: 'Other' }

/** Settings sections; the sidebar's Settings menu and the Settings page both use this list (?tab=key). */
export const SETTINGS_SECTIONS = [
  { key: 'company', label: 'Shop details', description: 'Printed at the top of every invoice.' },
  { key: 'currency', label: 'Currency', description: 'How money is shown everywhere.' },
  { key: 'datetime', label: 'Date & time', description: 'Your time zone and how dates look.' },
  { key: 'decimal', label: 'Decimals', description: 'How many digits after the point.' },
  { key: 'invoice', label: 'Invoice', description: 'Invoice number and receipt paper.' },
  { key: 'stock', label: 'Stock & tax', description: 'VAT, negative stock and expiry warnings.' },
  { key: 'pos', label: 'Counter & payments', description: 'Discount limit, due sales, shifts and the ways customers can pay.' },
  { key: 'backup', label: 'Backup', description: 'Automatic daily backup, and making or restoring one now.' },
] as const

/** Stock page views (?tab=key); the first one is shown when no tab is given. */
export const STOCK_VIEWS = [
  { key: 'stock', label: 'Current stock', description: 'What you have and what it is worth, at cost and at selling price.' },
  { key: 'expiry', label: 'Batches & expiry', description: 'Every batch still on the shelf, with its expiry date.' },
  { key: 'movements', label: 'Stock history', description: 'Every change to stock: sales, purchases, returns, waste and corrections.' },
  { key: 'adjustments', label: 'Corrections', description: 'Stock counts that were corrected by hand, and why.' },
] as const
