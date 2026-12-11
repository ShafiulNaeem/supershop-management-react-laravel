import { Receipt, ShoppingCart, Undo2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Button } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { useFormat } from '@/lib/format'
import { methodLabel, usePaymentMethods, useStaffOptions } from '@/lib/options'
import { SALE_STATUS } from '@/lib/labels'
import type { SaleRow } from '@/lib/types'
import { useCan } from '@/stores/auth'

export function SalesPage() {
  const can = useCan()
  const navigate = useNavigate()
  const { money, date } = useFormat()
  const methods = usePaymentMethods()
  const staff = useStaffOptions(can('users.view'))

  const columns: Column<SaleRow>[] = [
    {
      header: 'Invoice',
      sortKey: 'invoice_no',
      render: (s) => (
        <div>
          <p className="font-mono text-sm font-medium text-slate-900">{s.invoice_no}</p>
          {s.promo_code && <p className="text-xs text-brand-700">Promo {s.promo_code}</p>}
        </div>
      ),
    },
    { header: 'Date & time', sortKey: 'sold_at', render: (s) => date(s.sold_at, true) },
    { header: 'Customer', render: (s) => s.customer?.name ?? <span className="text-slate-400">Walk-in</span> },
    { header: 'Cashier', render: (s) => s.cashier?.name },
    { header: 'Paid by', render: (s) => [...new Set(s.payments.map((p) => methodLabel(methods, p.method)))].join(', ') || '—' },
    { header: 'Total', sortKey: 'total', className: 'text-right', render: (s) => <span className={s.status === 'voided' ? 'text-slate-400 line-through' : 'font-medium'}>{money(s.total)}</span> },
    { header: 'Due', sortKey: 'due', className: 'text-right', render: (s) => (Number(s.due) > 0 ? <span className="font-semibold text-red-600">{money(s.due)}</span> : '—') },
    { header: 'Status', render: (s) => <Badge tone={SALE_STATUS[s.status].tone}>{SALE_STATUS[s.status].label}</Badge> },
  ]

  return (
    <>
      <PageHeader
        title="Sales"
        description="Every bill made at the counter. Click a bill to see it, print it again, take a return or cancel it."
        actions={
          <>
            {can('sales.return') && (
              <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => navigate('/sales/return')}>Take a return</Button>
            )}
            <Button variant="secondary" onClick={() => navigate('/sale-returns')}>Returns list</Button>
            {can('pos.access') && (
              <Button icon={<ShoppingCart className="size-4" />} onClick={() => navigate('/pos')}>Open counter</Button>
            )}
          </>
        }
      />
      <DataTable<SaleRow>
        endpoint="sales"
        exportPermission="sales.export"
        noun="bills"
        columns={columns}
        searchPlaceholder="Search invoice no., customer name or phone, promo code"
        onRowClick={(s) => navigate(`/sales/${s.id}`)}
        summary={(s) => (
          <StatGrid>
            <StatCard label="Bills" value={s.count} />
            <StatCard label="Sales" value={money(s.total)} />
            <StatCard label="Returned" value={money(s.returned)} tone="amber" />
            <StatCard label="Net sales" value={money(Number(s.total) - Number(s.returned))} tone="green" hint={`${money(s.due)} still unpaid`} />
          </StatGrid>
        )}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="status" label="Any status" options={Object.entries(SALE_STATUS).map(([value, v]) => ({ value, label: v.label }))} />
            <FilterSelect param="method" label="Any payment" options={methods.map((m) => ({ value: m.key, label: m.label }))} />
            <FilterSelect param="payment_status" label="Paid or not" options={[{ value: 'due', label: 'Has due' }, { value: 'paid', label: 'Fully paid' }]} />
            {staff.length > 0 && <FilterSelect param="user_id" label="All cashiers" options={staff.map((u) => ({ value: String(u.id), label: u.name }))} />}
          </>
        }
        empty={<EmptyState icon={<Receipt className="size-7" />} title="No sales yet" message="Bills made at the counter show up here." action={can('pos.access') && <Button onClick={() => navigate('/pos')}>Open the counter</Button>} />}
      />
    </>
  )
}
