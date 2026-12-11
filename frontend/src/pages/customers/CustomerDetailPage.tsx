import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, HandCoins, Pencil } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ExportMenu } from '@/components/ExportMenu'
import { LedgerTable, PaymentModal } from '@/components/PaymentModal'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader, StatCard, StatGrid, StatusBadge } from '@/components/ui/Feedback'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { Customer, LedgerRow } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { CustomerForm } from './CustomersPage'

export function CustomerDetailPage() {
  const { id } = useParams()
  const can = useCan()
  const { money } = useFormat()
  const [range, setRange] = useState({ from: '', to: '' })
  const [collecting, setCollecting] = useState(false)
  const [editing, setEditing] = useState(false)

  const customer = useQuery({
    queryKey: ['customer', id],
    queryFn: async () => (await api.get<{ data: Customer }>(`customers/${id}`)).data.data,
  })
  const ledger = useQuery({
    queryKey: ['customer', id, 'ledger', range],
    queryFn: async () => (await api.get<{ data: LedgerRow[] }>(`customers/${id}/ledger`, { params: range })).data.data,
  })
  const c = customer.data
  if (!c) return <p className="py-20 text-center text-sm text-slate-500">Loading…</p>

  return (
    <>
      <Link to="/customers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> All customers
      </Link>
      <PageHeader
        title={c.name}
        description={[c.phone, c.email, c.address].filter(Boolean).join(' · ') || undefined}
        actions={
          <>
            <Link to={`/sales?customer_id=${c.id}`}>
              <Button variant="secondary">See bills</Button>
            </Link>
            {can('customers.edit') && (
              <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button>
            )}
            {can('customers.collect_due') && Number(c.due) > 0 && (
              <Button icon={<HandCoins className="size-4" />} onClick={() => setCollecting(true)}>Collect due</Button>
            )}
          </>
        }
      />
      <StatGrid>
        <StatCard label="Owes you now" value={<span className={Number(c.due) > 0 ? 'text-brand-700' : ''}>{money(c.due)}</span>} hint={<StatusBadge active={c.is_active} />} />
        <StatCard label="Total bought" value={money(c.sales_sum_total ?? 0)} hint={`${c.sales_count ?? 0} bills`} />
        <StatCard label="Dues collected" value={money(c.payments_sum_amount ?? 0)} />
        <StatCard label="Due limit" value={Number(c.due_limit) ? money(c.due_limit) : 'No limit'} hint={`Opening due ${money(c.opening_due)}`} />
      </StatGrid>
      <Card className="mt-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-semibold text-slate-900">Statement</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input type="date" aria-label="From" className="rounded-lg border border-slate-300 px-2.5 py-2" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
            <span className="text-slate-500">to</span>
            <input type="date" aria-label="To" className="rounded-lg border border-slate-300 px-2.5 py-2" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
            {can('customers.export') && <ExportMenu path={`customers/${c.id}/ledger`} params={range} />}
          </div>
        </div>
        {ledger.data ? (
          <LedgerTable rows={ledger.data} debitLabel="Bought / refunded" creditLabel="Paid / returned" balanceLabel="Owes" />
        ) : (
          <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
        )}
      </Card>
      <CustomerForm open={editing} customer={c} onClose={() => setEditing(false)} />
      {collecting && (
        <PaymentModal
          open
          onClose={() => setCollecting(false)}
          endpoint={`customers/${c.id}/payments`}
          title={`Collect due from ${c.name}`}
          description="The money clears their oldest unpaid bills first."
          owed={c.due}
          submitLabel="Save collection"
          refresh={['customer', 'customers', 'sales']}
        />
      )}
    </>
  )
}
