import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, HandCoins, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ExportMenu } from '@/components/ExportMenu'
import { LedgerTable, PaymentModal } from '@/components/PaymentModal'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader, StatCard, StatGrid, StatusBadge } from '@/components/ui/Feedback'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { LedgerRow, Supplier } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { SupplierForm } from './SuppliersPage'

/** SUP-02: totals and the full ledger with a running balance. */
export function SupplierDetailPage() {
  const { id } = useParams()
  const can = useCan()
  const { money } = useFormat()
  const [range, setRange] = useState({ from: '', to: '' })
  const [paying, setPaying] = useState(false)
  const [editing, setEditing] = useState(false)

  const supplier = useQuery({
    queryKey: ['supplier', id],
    queryFn: async () => (await api.get<{ data: Supplier }>(`suppliers/${id}`)).data.data,
  })
  const ledger = useQuery({
    queryKey: ['supplier', id, 'ledger', range],
    queryFn: async () => (await api.get<{ data: LedgerRow[] }>(`suppliers/${id}/ledger`, { params: range })).data.data,
  })
  const s = supplier.data
  if (!s) return <p className="py-20 text-center text-sm text-slate-500">Loading…</p>

  return (
    <>
      <Link to="/suppliers" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> All suppliers
      </Link>
      <PageHeader
        title={s.name}
        description={[s.company, s.phone, s.email, s.address].filter(Boolean).join(' · ') || undefined}
        actions={
          <>
            {can('purchases.create') && (
              <Link to={`/purchases/new?supplier_id=${s.id}`}>
                <Button variant="secondary" icon={<Plus className="size-4" />}>New purchase</Button>
              </Link>
            )}
            {can('suppliers.edit') && (
              <Button variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEditing(true)}>Edit</Button>
            )}
            {can('suppliers.pay') && (
              <Button icon={<HandCoins className="size-4" />} onClick={() => setPaying(true)}>Pay supplier</Button>
            )}
          </>
        }
      />
      <StatGrid>
        <StatCard label="You owe now" value={<span className={Number(s.balance) > 0 ? 'text-red-600' : ''}>{money(s.balance)}</span>} hint={<StatusBadge active={s.is_active} />} />
        <StatCard label="Total bought" value={money(s.purchases_sum_total ?? 0)} hint={`${s.purchases_count ?? 0} purchases`} />
        <StatCard label="Total paid" value={money(s.payments_sum_amount ?? 0)} />
        <StatCard label="Returned to them" value={money(s.returns_sum_total ?? 0)} hint={`Opening balance ${money(s.opening_balance)}`} />
      </StatGrid>

      <Card className="mt-6">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="font-semibold text-slate-900">Ledger</h2>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input type="date" aria-label="From" className="rounded-lg border border-slate-300 px-2.5 py-2" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
            <span className="text-slate-500">to</span>
            <input type="date" aria-label="To" className="rounded-lg border border-slate-300 px-2.5 py-2" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
            {can('suppliers.export') && <ExportMenu path={`suppliers/${s.id}/ledger`} params={range} />}
          </div>
        </div>
        {ledger.data ? (
          <LedgerTable rows={ledger.data} debitLabel="Bought" creditLabel="Paid / returned" balanceLabel="You owe" />
        ) : (
          <p className="py-10 text-center text-sm text-slate-500">Loading…</p>
        )}
      </Card>

      <SupplierForm open={editing} supplier={s} onClose={() => setEditing(false)} />
      {paying && (
        <PaymentModal
          open
          onClose={() => setPaying(false)}
          endpoint={`suppliers/${s.id}/payments`}
          title={`Pay ${s.name}`}
          description="The payment clears the oldest unpaid purchases first."
          owed={s.balance}
          submitLabel="Save payment"
          refresh={['supplier', 'suppliers', 'purchases']}
        />
      )}
    </>
  )
}
