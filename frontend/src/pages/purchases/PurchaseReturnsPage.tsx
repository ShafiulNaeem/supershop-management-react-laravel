import { ArrowLeft, Undo2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { EmptyState, PageHeader } from '@/components/ui/Feedback'
import { useFormat } from '@/lib/format'
import { useSuppliers } from '@/lib/options'

interface Row {
  id: number
  reference_no: string
  return_date: string
  total: string
  cash_received: string
  note: string | null
  supplier: { name: string } | null
  purchase: { id: number; reference_no: string } | null
}

export function PurchaseReturnsPage() {
  const { money, date } = useFormat()
  const navigate = useNavigate()
  const suppliers = useSuppliers()
  const columns: Column<Row>[] = [
    { header: 'Return', render: (r) => <span className="font-mono">{r.reference_no}</span> },
    { header: 'Date', sortKey: 'return_date', render: (r) => date(r.return_date) },
    { header: 'Purchase', render: (r) => <span className="font-mono text-brand-700">{r.purchase?.reference_no}</span> },
    { header: 'Supplier', render: (r) => r.supplier?.name },
    { header: 'Value', sortKey: 'total', className: 'text-right', render: (r) => money(r.total) },
    { header: 'Cash back', className: 'text-right', render: (r) => money(r.cash_received) },
    { header: 'Reason', render: (r) => <span className="text-slate-500">{r.note ?? '—'}</span> },
  ]
  return (
    <>
      <Link to="/purchases" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Purchases
      </Link>
      <PageHeader title="Returns to suppliers" description="Goods sent back. Open a purchase to make a new return." />
      <DataTable<Row>
        endpoint="purchase-returns"
        exportPath="purchase-returns"
        exportPermission="purchases.export"
        noun="returns"
        columns={columns}
        searchPlaceholder="Search return, purchase or supplier"
        onRowClick={(r) => r.purchase && navigate(`/purchases/${r.purchase.id}`)}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="supplier_id" label="All suppliers" options={suppliers.map((s) => ({ value: String(s.id), label: s.name }))} />
          </>
        }
        empty={<EmptyState icon={<Undo2 className="size-7" />} title="No returns" message="Returns you make from a purchase show up here." />}
      />
    </>
  )
}
