import { History } from 'lucide-react'
import { useState } from 'react'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Badge, EmptyState, PageHeader } from '@/components/ui/Feedback'
import { Modal } from '@/components/ui/Modal'
import { useFormat } from '@/lib/format'
import { useStaffOptions } from '@/lib/options'
import { useCan } from '@/stores/auth'

interface LogRow {
  id: number
  user: { id: number; name: string } | null
  action: string
  description: string
  subject_type: string | null
  subject_id: number | null
  properties: Record<string, unknown> | null
  ip: string | null
  created_at: string
}

const GROUPS: { value: string; label: string; tone: 'red' | 'amber' | 'blue' | 'green' | 'grey' }[] = [
  { value: 'price', label: 'Price changes', tone: 'amber' },
  { value: 'stock', label: 'Stock corrections', tone: 'blue' },
  { value: 'waste', label: 'Waste', tone: 'amber' },
  { value: 'sale', label: 'Cancelled sales', tone: 'red' },
  { value: 'purchase', label: 'Purchase edits', tone: 'blue' },
  { value: 'user', label: 'Staff accounts', tone: 'grey' },
  { value: 'role', label: 'Roles & permissions', tone: 'red' },
  { value: 'settings', label: 'Settings', tone: 'grey' },
  { value: 'products', label: 'Product import', tone: 'green' },
  { value: 'backup', label: 'Backups', tone: 'green' },
]

/** AUTH-06: a read-only record of sensitive changes. Nobody can edit or delete it from the app. */
export function ActivityPage() {
  const can = useCan()
  const { date } = useFormat()
  const staff = useStaffOptions(can('users.view'))
  const [open, setOpen] = useState<LogRow | null>(null)

  const columns: Column<LogRow>[] = [
    { header: 'When', sortKey: 'created_at', render: (l) => <span className="whitespace-nowrap">{date(l.created_at, true)}</span> },
    { header: 'Who', render: (l) => l.user?.name ?? 'System' },
    {
      header: 'Type',
      render: (l) => {
        const g = GROUPS.find((x) => l.action.startsWith(x.value))
        return <Badge tone={g?.tone ?? 'grey'}>{g?.label ?? l.action}</Badge>
      },
    },
    { header: 'What happened', render: (l) => <span className="text-slate-800">{l.description}</span> },
  ]

  return (
    <>
      <PageHeader title="Activity log" description="Who changed prices, stock, permissions or cancelled a sale, and when. This record cannot be changed." />
      <DataTable<LogRow>
        endpoint="audit-logs"
        exportPermission="audit_logs.export"
        noun="entries"
        columns={columns}
        searchPlaceholder="Search what happened or who"
        onRowClick={(l) => setOpen(l)}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="action" label="All types" options={GROUPS.map((g) => ({ value: g.value, label: g.label }))} />
            {staff.length > 0 && <FilterSelect param="user_id" label="Everyone" options={staff.map((u) => ({ value: String(u.id), label: u.name }))} />}
          </>
        }
        empty={<EmptyState icon={<History className="size-7" />} title="Nothing recorded yet" message="Sensitive changes will be listed here." />}
      />
      <Modal open={!!open} title="Activity details" description={open ? `${date(open.created_at, true)} · ${open.user?.name ?? 'System'}${open.ip ? ` · ${open.ip}` : ''}` : undefined} onClose={() => setOpen(null)}>
        {open && (
          <div className="space-y-3 text-sm">
            <p className="text-slate-800">{open.description}</p>
            <p className="font-mono text-xs text-slate-500">{open.action}{open.subject_type ? ` · ${open.subject_type.split('\\').pop()} #${open.subject_id}` : ''}</p>
            {open.properties && Object.keys(open.properties).length > 0 && (
              <dl className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                {Object.entries(open.properties).map(([k, v]) => (
                  <div key={k} className="grid grid-cols-3 gap-3 px-4 py-2">
                    <dt className="text-slate-500">{k.replace(/_/g, ' ')}</dt>
                    <dd className="col-span-2 font-mono text-xs break-all text-slate-800">{typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v)}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        )}
      </Modal>
    </>
  )
}
