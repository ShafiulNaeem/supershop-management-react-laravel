import { HandCoins, Pencil, Plus, Trash2, Truck } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { PaymentModal } from '@/components/PaymentModal'
import { Button, IconButton } from '@/components/ui/Button'
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui/Feedback'
import { Switch, TextArea, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import { statusOptions } from '@/lib/listParams'
import type { Supplier } from '@/lib/types'
import { useCan } from '@/stores/auth'

const blank = { name: '', company: '', phone: '', email: '', address: '', opening_balance: '', note: '', is_active: true }

/** Shared add/edit form for a supplier, also used on the supplier page. */
export function SupplierForm({ open, supplier, onClose }: { open: boolean; supplier: Supplier | null; onClose: () => void }) {
  const { save, errors } = useCrud('suppliers')
  const [form, setForm] = useState(blank)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const key = open ? String(supplier?.id ?? 'new') : null
  if (key !== loadedFor) {
    setLoadedFor(key)
    if (open)
      setForm(
        supplier
          ? {
              name: supplier.name,
              company: supplier.company ?? '',
              phone: supplier.phone ?? '',
              email: supplier.email ?? '',
              address: supplier.address ?? '',
              opening_balance: Number(supplier.opening_balance) ? String(Number(supplier.opening_balance)) : '',
              note: supplier.note ?? '',
              is_active: supplier.is_active,
            }
          : blank,
      )
  }
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  return (
    <Modal
      open={open}
      size="lg"
      title={supplier ? `Edit ${supplier.name}` : 'Add a supplier'}
      onClose={onClose}
      onSubmit={() => save.mutate({ id: supplier?.id, body: { ...form, opening_balance: form.opening_balance || 0 } }, { onSuccess: onClose })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {supplier ? 'Save changes' : 'Add supplier'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Name" required placeholder="Person you deal with" value={form.name} error={errors.name} onChange={set('name')} />
        <TextInput label="Company" placeholder="ACI Ltd." value={form.company} error={errors.company} onChange={set('company')} />
        <TextInput label="Phone" value={form.phone} error={errors.phone} onChange={set('phone')} />
        <TextInput label="Email" type="email" value={form.email} error={errors.email} onChange={set('email')} />
      </div>
      <TextInput label="Address" value={form.address} error={errors.address} onChange={set('address')} />
      <TextInput
        label="Opening balance"
        type="number"
        step="any"
        hint="What you already owed this supplier when you started using the app. Leave empty if nothing."
        value={form.opening_balance}
        error={errors.opening_balance}
        onChange={set('opening_balance')}
      />
      <TextArea label="Note" value={form.note} error={errors.note} onChange={set('note')} />
      <Switch label="Active" description="Turned-off suppliers cannot be picked for new purchases." checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
    </Modal>
  )
}

export function SuppliersPage() {
  const can = useCan()
  const navigate = useNavigate()
  const { money } = useFormat()
  const { remove } = useCrud('suppliers')
  const [editing, setEditing] = useState<Supplier | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [paying, setPaying] = useState<Supplier | null>(null)
  const [deleting, setDeleting] = useState<Supplier | null>(null)

  const columns: Column<Supplier>[] = [
    {
      header: 'Supplier',
      sortKey: 'name',
      render: (s) => (
        <div>
          <p className="font-medium text-slate-900">{s.name}</p>
          <p className="text-xs text-slate-500">{[s.company, s.phone].filter(Boolean).join(' · ') || '—'}</p>
        </div>
      ),
    },
    { header: 'Purchases', sortKey: 'purchases_count', render: (s) => s.purchases_count ?? 0 },
    { header: 'Total bought', className: 'text-right', render: (s) => money(s.purchases_sum_total ?? 0) },
    { header: 'Total paid', className: 'text-right', render: (s) => money(s.payments_sum_amount ?? 0) },
    {
      header: 'You owe',
      sortKey: 'balance',
      className: 'text-right',
      render: (s) => <span className={Number(s.balance) > 0 ? 'font-semibold text-red-600' : 'text-slate-500'}>{money(s.balance)}</span>,
    },
    { header: 'Status', render: (s) => <StatusBadge active={s.is_active} /> },
  ]

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Who you buy from, how much you bought and how much you still owe."
        actions={
          can('suppliers.create') && (
            <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(null); setFormOpen(true) }}>
              Add supplier
            </Button>
          )
        }
      />
      <DataTable<Supplier>
        endpoint="suppliers"
        exportPermission="suppliers.export"
        noun="suppliers"
        columns={columns}
        searchPlaceholder="Search name, company or phone"
        onRowClick={(s) => navigate(`/suppliers/${s.id}`)}
        filters={
          <>
            <FilterSelect param="has_due" label="Any balance" options={[{ value: '1', label: 'You owe them' }, { value: '0', label: 'Nothing owed' }]} />
            <FilterSelect param="is_active" label="All statuses" options={statusOptions} />
          </>
        }
        empty={
          <EmptyState
            icon={<Truck className="size-7" />}
            title="No suppliers yet"
            message="Add the companies and people you buy goods from."
            action={can('suppliers.create') && <Button onClick={() => setFormOpen(true)}>Add your first supplier</Button>}
          />
        }
        rowActions={(s) => (
          <>
            {can('suppliers.pay') && Number(s.balance) > 0 && (
              <IconButton tone="brand" icon={<HandCoins />} label="Pay supplier" onClick={() => setPaying(s)} />
            )}
            {can('suppliers.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => { setEditing(s); setFormOpen(true) }} />
            )}
            {can('suppliers.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(s)} />
            )}
          </>
        )}
      />
      <SupplierForm open={formOpen} supplier={editing} onClose={() => setFormOpen(false)} />
      {paying && (
        <PaymentModal
          open
          onClose={() => setPaying(null)}
          endpoint={`suppliers/${paying.id}/payments`}
          title={`Pay ${paying.name}`}
          description="The payment clears the oldest unpaid purchases first."
          owed={paying.balance}
          submitLabel="Save payment"
          refresh={['suppliers', 'purchases', 'supplier']}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="Suppliers with purchases or payments are kept for your records; turn them off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
