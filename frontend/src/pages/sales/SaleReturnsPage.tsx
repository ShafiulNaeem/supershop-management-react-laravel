import { Undo2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Button } from '@/components/ui/Button'
import { EmptyState, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { useFormat } from '@/lib/format'
import { methodLabel, usePaymentMethods } from '@/lib/options'
import { useCan } from '@/stores/auth'

interface ReturnRow {
  id: number
  reference_no: string
  returned_at: string
  sale_id: number
  sale: { id: number; invoice_no: string; customer: { name: string } | null } | null
  items_count: number
  total: string
  due_reduced: string
  refund_amount: string
  refund_method: string | null
  reason: string | null
  creator: { name: string } | null
}

export function SaleReturnsPage() {
  const can = useCan()
  const navigate = useNavigate()
  const { money, date } = useFormat()
  const methods = usePaymentMethods()

  const columns: Column<ReturnRow>[] = [
    { header: 'Return', sortKey: 'returned_at', render: (r) => <span className="font-mono text-sm font-medium">{r.reference_no}</span> },
    { header: 'Date', render: (r) => date(r.returned_at, true) },
    { header: 'From bill', render: (r) => <span className="font-mono text-sm">{r.sale?.invoice_no}</span> },
    { header: 'Customer', render: (r) => r.sale?.customer?.name ?? <span className="text-slate-400">Walk-in</span> },
    { header: 'Items', render: (r) => r.items_count },
    { header: 'Value', sortKey: 'total', className: 'text-right', render: (r) => money(r.total) },
    { header: 'Refunded', className: 'text-right', render: (r) => (Number(r.refund_amount) > 0 ? `${money(r.refund_amount)} · ${methodLabel(methods, r.refund_method)}` : '—') },
    { header: 'Reason', render: (r) => r.reason ?? '—' },
    { header: 'By', render: (r) => r.creator?.name },
  ]

  return (
    <>
      <PageHeader
        title="Customer returns"
        description="Goods customers brought back. Each return put the goods back into stock."
        actions={can('sales.return') && <Button icon={<Undo2 className="size-4" />} onClick={() => navigate('/sales/return')}>Take a return</Button>}
      />
      <DataTable<ReturnRow>
        endpoint="sale-returns"
        exportPath="sale-returns"
        exportPermission="sales.export"
        noun="returns"
        columns={columns}
        searchPlaceholder="Search return no., bill no. or reason"
        onRowClick={(r) => navigate(`/sales/${r.sale_id}`)}
        summary={(s) => (
          <StatGrid>
            <StatCard label="Returns" value={s.count} />
            <StatCard label="Value" value={money(s.total)} tone="amber" />
            <StatCard label="Money given back" value={money(s.refunded)} tone="red" />
          </StatGrid>
        )}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="refund_method" label="Any refund method" options={methods.map((m) => ({ value: m.key, label: m.label }))} />
          </>
        }
        empty={<EmptyState icon={<Undo2 className="size-7" />} title="No returns" message="When a customer brings goods back, record it from the bill." />}
      />
    </>
  )
}
