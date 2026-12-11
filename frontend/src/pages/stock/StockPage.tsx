import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Boxes, ClipboardEdit, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { STOCK_VIEWS } from '@/lib/labels'
import { api, errorMessage } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useListParams } from '@/lib/listParams'
import { useLookups } from '@/lib/lookups'
import type { Batch } from '@/lib/types'
import { useAuth, useCan } from '@/stores/auth'
import { toast } from '@/stores/toast'
import { StockAdjustModal } from './StockAdjustModal'

interface StockRow {
  id: number
  name: string
  sku: string
  category: string | null
  unit: string | null
  stock_qty: string
  reorder_level: string
  is_low_stock: boolean
  is_out_of_stock: boolean
  cost_price: string | null
  sale_price: string
  cost_value: string | null
  sale_value: string
  last_sold_at: string | null
}

interface Movement {
  id: number
  created_at: string
  product: { name: string; sku: string; unit?: { short_name: string } } | null
  type: string
  quantity: string
  balance_after: string
  batch: { batch_no: string | null } | null
  reference_no: string | null
  note: string | null
  user: { name: string } | null
}

interface Adjustment {
  id: number
  reference_no: string
  adjustment_date: string
  product: { name: string; unit?: { short_name: string } } | null
  quantity: string
  reason: string
  note: string | null
  creator: { name: string } | null
}

const TYPES: Record<string, string> = {
  purchase: 'Purchase', purchase_return: 'Returned to supplier', purchase_edit: 'Purchase edited', purchase_delete: 'Purchase deleted',
  sale: 'Sale', sale_return: 'Customer return', sale_void: 'Sale cancelled', adjustment: 'Stock correction', waste: 'Waste',
}
const REASONS: Record<string, string> = { count_difference: 'Count difference', lost: 'Lost / stolen', found: 'Found extra', opening: 'Opening stock', other: 'Other' }

/** INV-02..05, RPT-08, RPT-12, EXY-05. */
export function StockPage() {
  const can = useCan()
  const { get } = useListParams()
  const view = STOCK_VIEWS.find((v) => v.key === get('tab')) ?? STOCK_VIEWS[0]
  const tab = view.key
  const [adjusting, setAdjusting] = useState(false)
  const { money, qty, date } = useFormat()
  const { categories } = useLookups()
  const nearDays = useAuth((s) => s.settings?.stock.near_expiry_days) ?? 30
  const qc = useQueryClient()

  const waste = useMutation({
    mutationFn: async (b: Batch) => (await api.post<{ message: string }>(`batches/${b.id}/waste`)).data,
    onSuccess: (res) => {
      toast.success(res.message)
      ;['stock', 'wastes', 'products'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const stockColumns: Column<StockRow>[] = [
    { header: 'Product', sortKey: 'name', render: (r) => (<div><p className="font-medium text-slate-900">{r.name}</p><p className="text-xs text-slate-500">{r.sku} · {r.category}</p></div>) },
    {
      header: 'In stock', sortKey: 'stock_qty', className: 'text-right',
      render: (r) => (<span className={r.is_out_of_stock ? 'font-semibold text-red-600' : r.is_low_stock ? 'font-semibold text-brand-600' : ''}>{qty(r.stock_qty)} {r.unit}</span>),
    },
    { header: 'Status', render: (r) => (r.is_out_of_stock ? <Badge tone="red">Out of stock</Badge> : r.is_low_stock ? <Badge tone="amber">Low (reorder at {qty(r.reorder_level)})</Badge> : <Badge tone="green">OK</Badge>) },
    ...(can('products.view_cost') ? [{ header: 'Value at cost', className: 'text-right', render: (r: StockRow) => money(r.cost_value) } as Column<StockRow>] : []),
    { header: 'Value at selling price', className: 'text-right', render: (r) => money(r.sale_value) },
    { header: 'Last sold', render: (r) => (r.last_sold_at ? date(r.last_sold_at) : <span className="text-slate-400">Never</span>) },
  ]

  const batchColumns: Column<Batch>[] = [
    { header: 'Product', render: (b) => (<div><p className="font-medium text-slate-900">{b.product.name}</p><p className="text-xs text-slate-500">{b.batch_no ? `Batch ${b.batch_no}` : 'No batch no.'}</p></div>) },
    { header: 'Expires', sortKey: 'expiry_date', render: (b) => (b.expiry_date ? date(b.expiry_date) : <span className="text-slate-400">No date</span>) },
    {
      header: 'Days left',
      render: (b) => b.days_left === null ? '—' : b.is_expired ? <Badge tone="red">Expired {Math.abs(b.days_left)}d ago</Badge> : b.days_left <= nearDays ? <Badge tone="amber">{b.days_left === 0 ? "Today" : `${b.days_left} ${b.days_left === 1 ? "day" : "days"}`}</Badge> : <Badge tone="green">{b.days_left} days</Badge>,
    },
    { header: 'Left', sortKey: 'quantity_remaining', className: 'text-right', render: (b) => `${qty(b.quantity_remaining)} ${b.unit ?? ''}` },
    ...(can('products.view_cost') ? [{ header: 'Value', className: 'text-right', render: (b: Batch) => money(b.value) } as Column<Batch>] : []),
  ]

  const movementColumns: Column<Movement>[] = [
    { header: 'When', sortKey: 'created_at', render: (m) => date(m.created_at, true) },
    { header: 'Product', render: (m) => m.product?.name },
    { header: 'What happened', render: (m) => (<div><p>{TYPES[m.type] ?? m.type}</p>{m.note && <p className="text-xs text-slate-500">{m.note}</p>}</div>) },
    { header: 'Change', sortKey: 'quantity', className: 'text-right', render: (m) => <span className={Number(m.quantity) < 0 ? 'text-red-600' : 'text-brand-700'}>{Number(m.quantity) > 0 ? '+' : ''}{qty(m.quantity)}</span> },
    { header: 'Stock after', className: 'text-right', render: (m) => qty(m.balance_after) },
    { header: 'Reference', render: (m) => <span className="font-mono text-xs">{m.reference_no}</span> },
    { header: 'By', render: (m) => m.user?.name ?? '—' },
  ]

  const adjustmentColumns: Column<Adjustment>[] = [
    { header: 'Reference', render: (a) => <span className="font-mono text-sm">{a.reference_no}</span> },
    { header: 'Date', sortKey: 'adjustment_date', render: (a) => date(a.adjustment_date) },
    { header: 'Product', render: (a) => a.product?.name },
    { header: 'Change', sortKey: 'quantity', className: 'text-right', render: (a) => <span className={Number(a.quantity) < 0 ? 'text-red-600' : 'text-brand-700'}>{Number(a.quantity) > 0 ? '+' : ''}{qty(a.quantity)} {a.product?.unit?.short_name}</span> },
    { header: 'Reason', render: (a) => (<div><p>{REASONS[a.reason] ?? a.reason}</p>{a.note && <p className="text-xs text-slate-500">{a.note}</p>}</div>) },
    { header: 'By', render: (a) => a.creator?.name },
  ]

  return (
    <>
      <PageHeader
        title={view.label}
        description={view.description}
        actions={can('stock.adjust') && <Button icon={<ClipboardEdit className="size-4" />} onClick={() => setAdjusting(true)}>Correct stock</Button>}
      />
      {tab === 'stock' && (
        <DataTable<StockRow>
          key="stock"
          endpoint="stock"
          exportPermission="stock.export"
          noun="products"
          columns={stockColumns}
          searchPlaceholder="Search product, SKU or barcode"
          summary={(s) => (
            <StatGrid>
              <StatCard label="Products" value={s.products} />
              {s.cost_value !== undefined ? <StatCard label="Stock value (cost)" value={money(s.cost_value)} /> : <StatCard label="Stock value (selling)" value={money(s.sale_value)} />}
              <StatCard label="Low stock" value={s.low_count ?? 0} tone="amber" />
              <StatCard label="Out of stock" value={s.out_count ?? 0} tone="red" />
            </StatGrid>
          )}
          filters={
            <>
              <FilterSelect param="status" label="All stock" options={[{ value: 'low', label: 'Low stock' }, { value: 'out', label: 'Out of stock' }, { value: 'in', label: 'In stock' }, { value: 'slow', label: 'Not sold in 30 days' }]} />
              <FilterSelect param="category_id" label="All categories" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
            </>
          }
          empty={<EmptyState icon={<Boxes className="size-7" />} title="No products" message="Add products, then record a purchase to bring stock in." />}
        />
      )}
      {tab === 'expiry' && (
        <DataTable<Batch>
          key="expiry"
          endpoint="stock/batches"
          exportPath="stock/batches"
          exportPermission="stock.export"
          noun="batches"
          columns={batchColumns}
          searchPlaceholder="Search product or batch no."
          summary={(s) => (
            <StatGrid>
              <StatCard label="Batches" value={s.batches} />
              {s.cost_value !== undefined && <StatCard label="Value" value={money(s.cost_value)} />}
            </StatGrid>
          )}
          filters={<FilterSelect param="expiry" label="All batches" options={[{ value: 'expired', label: 'Expired' }, { value: '7', label: 'Expiring in 7 days' }, { value: '30', label: 'Expiring in 30 days' }, { value: '60', label: 'Expiring in 60 days' }, { value: 'dated', label: 'With expiry date' }]} />}
          empty={<EmptyState icon={<Boxes className="size-7" />} title="No batches in stock" message="Each purchase line becomes a batch with its own expiry date." />}
          rowActions={(b) => b.is_expired && can('wastes.create') ? (
            <IconButton tone="red" icon={<Trash2 />} label="Move to waste" loading={waste.isPending && waste.variables?.id === b.id} onClick={() => waste.mutate(b)} />
          ) : null}
        />
      )}
      {tab === 'movements' && (
        <DataTable<Movement>
          key="movements"
          endpoint="stock/movements"
          exportPath="stock/movements"
          exportPermission="stock.export"
          noun="changes"
          columns={movementColumns}
          searchPlaceholder="Search product or reference"
          filters={
            <>
              <DateRangeFilter />
              <FilterSelect param="type" label="All changes" options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />
            </>
          }
          empty={<EmptyState icon={<Boxes className="size-7" />} title="No stock changes yet" message="Purchases, sales, returns, waste and corrections all appear here." />}
        />
      )}
      {tab === 'adjustments' && (
        <DataTable<Adjustment>
          key="adjustments"
          endpoint="stock/adjustments"
          exportPath="stock/adjustments"
          exportPermission="stock.export"
          noun="corrections"
          columns={adjustmentColumns}
          searchPlaceholder="Search product or reference"
          filters={
            <>
              <DateRangeFilter />
              <FilterSelect param="reason" label="All reasons" options={Object.entries(REASONS).map(([value, label]) => ({ value, label }))} />
            </>
          }
          empty={<EmptyState icon={<ClipboardEdit className="size-7" />} title="No corrections" message="Use Correct stock when the count on the shelf differs." />}
        />
      )}
      <StockAdjustModal open={adjusting} onClose={() => setAdjusting(false)} />
    </>
  )
}
