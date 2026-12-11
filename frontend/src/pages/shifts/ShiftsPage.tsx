import { useQuery } from '@tanstack/react-query'
import { Clock } from 'lucide-react'
import { useState } from 'react'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Badge, EmptyState, PageHeader } from '@/components/ui/Feedback'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useStaffOptions } from '@/lib/options'
import type { ShiftSummary } from '@/lib/types'
import { useCan } from '@/stores/auth'

/** POS-12: every cash register shift, with what the drawer should hold and what was counted. */
export function ShiftsPage() {
  const can = useCan()
  const { money, date } = useFormat()
  const staff = useStaffOptions(can('users.view'))
  const [open, setOpen] = useState<number | null>(null)

  const columns: Column<ShiftSummary>[] = [
    { header: 'Cashier', render: (s) => <span className="font-medium text-slate-900">{s.user?.name}</span> },
    { header: 'Opened', sortKey: 'opened_at', render: (s) => date(s.opened_at, true) },
    { header: 'Closed', sortKey: 'closed_at', render: (s) => (s.closed_at ? date(s.closed_at, true) : <Badge tone="green">Open now</Badge>) },
    { header: 'Bills', render: (s) => s.bills },
    { header: 'Sales', className: 'text-right', render: (s) => money(s.sales_total) },
    { header: 'Cash expected', className: 'text-right', render: (s) => money(s.expected_cash) },
    { header: 'Cash counted', className: 'text-right', render: (s) => (s.counted_cash === null ? '—' : money(s.counted_cash)) },
    {
      header: 'Difference',
      sortKey: 'difference',
      className: 'text-right',
      render: (s) => {
        if (s.difference === null) return '—'
        const d = Number(s.difference)
        return <span className={d < 0 ? 'font-semibold text-red-600' : d > 0 ? 'font-semibold text-brand-700' : 'text-brand-700'}>{d === 0 ? 'Matched' : `${d > 0 ? '+' : ''}${money(d)}`}</span>
      },
    },
  ]

  return (
    <>
      <PageHeader title="Shifts" description="Cash drawer sessions. A shortage shows in red, extra cash in amber." />
      <DataTable<ShiftSummary>
        endpoint="shifts"
        exportPermission="shifts.export"
        noun="shifts"
        columns={columns}
        searchPlaceholder="Search cashier or note"
        onRowClick={(s) => setOpen(s.id)}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="state" label="Open and closed" options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />
            {staff.length > 0 && <FilterSelect param="user_id" label="All cashiers" options={staff.map((u) => ({ value: String(u.id), label: u.name }))} />}
          </>
        }
        empty={<EmptyState icon={<Clock className="size-7" />} title="No shifts yet" message="Cashiers start a shift from the counter screen." />}
      />
      {open !== null && <ShiftDetail id={open} onClose={() => setOpen(null)} />}
    </>
  )
}

function ShiftDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { money, date } = useFormat()
  const { data: s } = useQuery({ queryKey: ['shift', id], queryFn: async () => (await api.get<{ data: ShiftSummary }>(`shifts/${id}`)).data.data })
  return (
    <Modal open title={s ? `${s.user?.name}'s shift` : 'Shift'} description={s ? `${date(s.opened_at, true)} → ${s.closed_at ? date(s.closed_at, true) : 'still open'}` : undefined} onClose={onClose}>
      {!s ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <div className="space-y-4 text-sm">
          <table className="w-full">
            <thead className="text-left text-xs text-slate-500">
              <tr><th className="py-1">Method</th><th className="py-1 text-right">Sales</th><th className="py-1 text-right">Due collected</th><th className="py-1 text-right">Refunds</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.methods.map((m) => (
                <tr key={m.method}><td className="py-1.5">{m.label}</td><td className="py-1.5 text-right">{money(m.sales)}</td><td className="py-1.5 text-right">{money(m.due_collected)}</td><td className="py-1.5 text-right">{money(m.refunds)}</td></tr>
              ))}
            </tbody>
          </table>
          <div className="space-y-1 rounded-xl bg-slate-50 p-4">
            <div className="flex justify-between"><span>Opening cash</span><span>{money(s.opening_cash)}</span></div>
            <div className="flex justify-between"><span>Bills / sales</span><span>{s.bills} · {money(s.sales_total)}</span></div>
            <div className="flex justify-between"><span>Sold on due</span><span>{money(s.due_given)}</span></div>
            <div className="flex justify-between font-semibold"><span>Cash that should be in drawer</span><span>{money(s.expected_cash)}</span></div>
            {s.counted_cash !== null && <div className="flex justify-between"><span>Cash counted</span><span>{money(s.counted_cash)}</span></div>}
            {s.difference !== null && <div className="flex justify-between font-semibold"><span>Difference</span><span className={Number(s.difference) < 0 ? 'text-red-600' : ''}>{money(s.difference)}</span></div>}
          </div>
          {s.note && <p className="whitespace-pre-line text-slate-600">Note: {s.note}</p>}
        </div>
      )}
    </Modal>
  )
}
