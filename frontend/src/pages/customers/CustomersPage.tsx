import { HandCoins, Pencil, Plus, Trash2, UserRound } from 'lucide-react'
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
import type { Customer } from '@/lib/types'
import { useCan } from '@/stores/auth'

const blank = { name: '', phone: '', email: '', address: '', opening_due: '', due_limit: '', note: '', is_active: true }

export function CustomerForm({
  open,
  customer,
  onClose,
  onSaved,
}: {
  open: boolean
  customer: Customer | null
  onClose: () => void
  onSaved?: (c: Customer) => void
}) {
  const { save, errors } = useCrud('customers')
  const [form, setForm] = useState(blank)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const key = open ? String(customer?.id ?? 'new') : null
  if (key !== loadedFor) {
    setLoadedFor(key)
    if (open)
      setForm(
        customer
          ? {
              name: customer.name,
              phone: customer.phone ?? '',
              email: customer.email ?? '',
              address: customer.address ?? '',
              opening_due: Number(customer.opening_due) ? String(Number(customer.opening_due)) : '',
              due_limit: Number(customer.due_limit) ? String(Number(customer.due_limit)) : '',
              note: customer.note ?? '',
              is_active: customer.is_active,
            }
          : blank,
      )
  }
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  return (
    <Modal
      open={open}
      size="lg"
      title={customer ? `Edit ${customer.name}` : 'Add a customer'}
      onClose={onClose}
      onSubmit={() =>
        save.mutate(
          { id: customer?.id, body: { ...form, opening_due: form.opening_due || 0, due_limit: form.due_limit || 0 } },
          {
            onSuccess: (res) => {
              onSaved?.(res.data as Customer)
              onClose()
            },
          },
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {customer ? 'Save changes' : 'Add customer'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Name" required autoFocus value={form.name} error={errors.name} onChange={set('name')} />
        <TextInput label="Phone" hint="Used to find the customer at the counter" value={form.phone} error={errors.phone} onChange={set('phone')} />
        <TextInput label="Email" type="email" value={form.email} error={errors.email} onChange={set('email')} />
        <TextInput label="Address" value={form.address} error={errors.address} onChange={set('address')} />
        <TextInput
          label="Opening due"
          type="number"
          min="0"
          step="any"
          hint="What they already owed before you started using the app"
          value={form.opening_due}
          error={errors.opening_due}
          onChange={set('opening_due')}
        />
        <TextInput
          label="Due limit"
          type="number"
          min="0"
          step="any"
          hint="Most they may owe. Empty = no limit."
          value={form.due_limit}
          error={errors.due_limit}
          onChange={set('due_limit')}
        />
      </div>
      <TextArea label="Note" value={form.note} error={errors.note} onChange={set('note')} />
      <Switch label="Active" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
    </Modal>
  )
}

export function CustomersPage() {
  const can = useCan()
  const navigate = useNavigate()
  const { money } = useFormat()
  const { remove } = useCrud('customers')
  const [editing, setEditing] = useState<Customer | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [collecting, setCollecting] = useState<Customer | null>(null)
  const [deleting, setDeleting] = useState<Customer | null>(null)

  const columns: Column<Customer>[] = [
    {
      header: 'Customer',
      sortKey: 'name',
      render: (c) => (
        <div>
          <p className="font-medium text-slate-900">{c.name}</p>
          <p className="text-xs text-slate-500">{c.phone || '—'}</p>
        </div>
      ),
    },
    { header: 'Bills', sortKey: 'sales_count', render: (c) => c.sales_count ?? 0 },
    { header: 'Total bought', className: 'text-right', render: (c) => money(c.sales_sum_total ?? 0) },
    {
      header: 'Owes you',
      sortKey: 'due',
      className: 'text-right',
      render: (c) => <span className={Number(c.due) > 0 ? 'font-semibold text-brand-700' : 'text-slate-500'}>{money(c.due)}</span>,
    },
    { header: 'Status', render: (c) => <StatusBadge active={c.is_active} /> },
  ]

  return (
    <>
      <PageHeader
        title="Customers"
        description="Regular customers, what they bought and what they still owe."
        actions={
          can('customers.create') && (
            <Button icon={<Plus className="size-4" />} onClick={() => { setEditing(null); setFormOpen(true) }}>
              Add customer
            </Button>
          )
        }
      />
      <DataTable<Customer>
        endpoint="customers"
        exportPermission="customers.export"
        noun="customers"
        columns={columns}
        searchPlaceholder="Search name or phone"
        onRowClick={(c) => navigate(`/customers/${c.id}`)}
        filters={
          <>
            <FilterSelect param="has_due" label="Any due" options={[{ value: '1', label: 'Owes money' }, { value: '0', label: 'Nothing owed' }]} />
            <FilterSelect param="is_active" label="All statuses" options={statusOptions} />
          </>
        }
        empty={
          <EmptyState
            icon={<UserRound className="size-7" />}
            title="No customers yet"
            message="Walk-in customers do not need to be added. Add regular customers to sell on due or give promos."
            action={can('customers.create') && <Button onClick={() => setFormOpen(true)}>Add a customer</Button>}
          />
        }
        rowActions={(c) => (
          <>
            {can('customers.collect_due') && Number(c.due) > 0 && (
              <IconButton tone="brand" icon={<HandCoins />} label="Collect due" onClick={() => setCollecting(c)} />
            )}
            {can('customers.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => { setEditing(c); setFormOpen(true) }} />
            )}
            {can('customers.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(c)} />
            )}
          </>
        )}
      />
      <CustomerForm open={formOpen} customer={editing} onClose={() => setFormOpen(false)} />
      {collecting && (
        <PaymentModal
          open
          onClose={() => setCollecting(null)}
          endpoint={`customers/${collecting.id}/payments`}
          title={`Collect due from ${collecting.name}`}
          description="The money clears their oldest unpaid bills first."
          owed={collecting.due}
          submitLabel="Save collection"
          refresh={['customers', 'customer', 'sales']}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="Customers with bills or payments are kept for your records; turn them off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
