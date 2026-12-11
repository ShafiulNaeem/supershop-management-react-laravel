import { FolderOpen, Paperclip, Pencil, Plus, Trash2, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { Button, IconButton } from '@/components/ui/Button'
import { EmptyState, PageHeader, StatCard, StatGrid, StatusBadge } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextArea, TextInput } from '@/components/ui/Field'
import { FileInput } from '@/components/ui/FileInput'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import { methodLabel, todayISO, toDateInput, useExpenseCategories, usePaymentMethods } from '@/lib/options'
import type { Expense, ExpenseCategory } from '@/lib/types'
import { useCan } from '@/stores/auth'

/** EXP-01..03: shop costs such as rent, bills and salary, with an optional receipt photo. */
export function ExpensesPage() {
  const [params] = useSearchParams()
  const categories = params.get('tab') === 'categories'
  return (
    <>
      {categories ? (
        <PageHeader title="Expense categories" description="Groups such as rent, bills and salary, so the profit & loss report can show where money went." />
      ) : (
        <PageHeader title="Expenses" description="Money spent to run the shop. It is taken off the profit in the profit & loss report." />
      )}
      {categories ? <CategoryList /> : <ExpenseList key="expenses" />}
    </>
  )
}

const blankExpense = { expense_category_id: '', expense_date: todayISO(), amount: '', payment_method: 'cash', paid_to: '', note: '' }

function ExpenseList() {
  const can = useCan()
  const { money, date } = useFormat()
  const methods = usePaymentMethods()
  const categories = useExpenseCategories()
  const { save, remove, errors, setErrors } = useCrud('expenses')
  const [editing, setEditing] = useState<Expense | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(blankExpense)
  const [file, setFile] = useState<File | null>(null)
  const [removeFile, setRemoveFile] = useState(false)
  const [deleting, setDeleting] = useState<Expense | null>(null)

  const open = (e?: Expense) => {
    setErrors({})
    setEditing(e ?? null)
    setFile(null)
    setRemoveFile(false)
    setForm(
      e
        ? { expense_category_id: String(e.expense_category_id), expense_date: toDateInput(e.expense_date), amount: e.amount, payment_method: e.payment_method, paid_to: e.paid_to ?? '', note: e.note ?? '' }
        : { ...blankExpense, expense_date: todayISO(), payment_method: methods[0]?.key ?? 'cash' },
    )
    setFormOpen(true)
  }

  const submit = () => {
    const body = new FormData()
    Object.entries(form).forEach(([k, v]) => body.append(k, v))
    if (file) body.append('attachment', file)
    if (removeFile) body.append('remove_attachment', '1')
    save.mutate({ id: editing?.id, body }, { onSuccess: () => setFormOpen(false) })
  }

  const columns: Column<Expense>[] = [
    { header: 'Date', sortKey: 'expense_date', render: (e) => date(e.expense_date) },
    {
      header: 'What for',
      render: (e) => (
        <div>
          <p className="font-medium text-slate-900">{e.category?.name}</p>
          <p className="font-mono text-xs text-slate-500">{e.reference_no}</p>
        </div>
      ),
    },
    { header: 'Paid to', render: (e) => e.paid_to ?? '—' },
    { header: 'Paid by', render: (e) => methodLabel(methods, e.payment_method) },
    { header: 'Amount', sortKey: 'amount', className: 'text-right', render: (e) => <span className="font-semibold">{money(e.amount)}</span> },
    { header: 'Note', render: (e) => <span className="line-clamp-1 max-w-xs text-slate-600">{e.note ?? '—'}</span> },
    {
      header: 'Receipt',
      render: (e) =>
        e.attachment_url ? (
          <a href={e.attachment_url} target="_blank" rel="noreferrer" className="text-brand-700" aria-label="Open receipt" onClick={(ev) => ev.stopPropagation()}>
            <Paperclip className="size-4" />
          </a>
        ) : (
          '—'
        ),
    },
  ]

  return (
    <>
      <DataTable<Expense>
        endpoint="expenses"
        exportPermission="expenses.export"
        noun="expenses"
        columns={columns}
        searchPlaceholder="Search reference, paid to, note or category"
        actions={can('expenses.create') && <Button icon={<Plus className="size-4" />} onClick={() => open()}>Add expense</Button>}
        summary={(s) => (
          <StatGrid>
            <StatCard label="Entries" value={s.count} />
            <StatCard label="Total spent" value={money(s.total)} tone="red" />
          </StatGrid>
        )}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="expense_category_id" label="All categories" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
            <FilterSelect param="payment_method" label="Any payment" options={methods.map((m) => ({ value: m.key, label: m.label }))} />
          </>
        }
        empty={<EmptyState icon={<Wallet className="size-7" />} title="No expenses yet" message="Write down rent, bills, salary and other costs to see your real profit." action={can('expenses.create') && <Button onClick={() => open()}>Add expense</Button>} />}
        rowActions={(e) => (
          <>
            {can('expenses.edit') && <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => open(e)} />}
            {can('expenses.delete') && <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(e)} />}
          </>
        )}
      />
      <Modal
        open={formOpen}
        title={editing ? `Edit expense ${editing.reference_no}` : 'Add expense'}
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>Save</Button>
          </>
        }
      >
        <SelectInput label="What was it for?" required value={form.expense_category_id} onChange={(e) => setForm({ ...form, expense_category_id: e.target.value })} error={errors.expense_category_id}>
          <option value="">Choose…</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectInput>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Amount" required type="number" min="0" step="any" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={errors.amount} />
          <TextInput label="Date" required type="date" max={todayISO()} value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} error={errors.expense_date} />
          <SelectInput label="Paid by" value={form.payment_method} onChange={(e) => setForm({ ...form, payment_method: e.target.value })} error={errors.payment_method}>
            {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </SelectInput>
          <TextInput label="Paid to" value={form.paid_to} onChange={(e) => setForm({ ...form, paid_to: e.target.value })} placeholder="e.g. landlord, DESCO" error={errors.paid_to} />
        </div>
        <TextArea label="Note" rows={2} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} error={errors.note} />
        <FileInput label="Receipt photo or PDF (optional)" accept="image/*,application/pdf" hint="A photo or PDF of the bill" file={file} onChange={setFile} error={errors.attachment} />
        {editing?.attachment_url && !file && (
          <Switch label="Remove the saved receipt" checked={removeFile} onChange={setRemoveFile} />
        )}
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title="Delete this expense?"
        message={deleting ? `${deleting.category?.name} · ${money(deleting.amount)} on ${date(deleting.expense_date)}` : ''}
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting!.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}

function CategoryList() {
  const can = useCan()
  const { money } = useFormat()
  const { save, remove, errors, setErrors } = useCrud('expense-categories', ['expense-categories-options'])
  const [editing, setEditing] = useState<ExpenseCategory | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', is_active: true })
  const [deleting, setDeleting] = useState<ExpenseCategory | null>(null)

  const open = (c?: ExpenseCategory) => {
    setErrors({})
    setEditing(c ?? null)
    setForm(c ? { name: c.name, description: c.description ?? '', is_active: c.is_active } : { name: '', description: '', is_active: true })
    setFormOpen(true)
  }

  const columns: Column<ExpenseCategory>[] = [
    { header: 'Name', sortKey: 'name', render: (c) => <span className="font-medium text-slate-900">{c.name}</span> },
    { header: 'Description', render: (c) => c.description ?? '—' },
    { header: 'Entries', sortKey: 'expenses_count', render: (c) => c.expenses_count ?? 0 },
    { header: 'Total spent', className: 'text-right', render: (c) => money(c.expenses_sum_amount ?? 0) },
    { header: 'Status', render: (c) => <StatusBadge active={c.is_active} /> },
  ]

  return (
    <>
      <DataTable<ExpenseCategory>
        endpoint="expense-categories"
        exportPermission="expenses.export"
        noun="categories"
        columns={columns}
        searchPlaceholder="Search category"
        actions={can('expenses.create') && <Button icon={<Plus className="size-4" />} onClick={() => open()}>Add category</Button>}
        filters={<FilterSelect param="is_active" label="Active and inactive" options={[{ value: '1', label: 'Active' }, { value: '0', label: 'Inactive' }]} />}
        empty={<EmptyState icon={<FolderOpen className="size-7" />} title="No categories" message="Group expenses as rent, bills, salary and so on." />}
        rowActions={(c) => (
          <>
            {can('expenses.edit') && <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => open(c)} />}
            {can('expenses.delete') && <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(c)} />}
          </>
        )}
      />
      <Modal
        open={formOpen}
        title={editing ? `Edit ${editing.name}` : 'Add expense category'}
        onClose={() => setFormOpen(false)}
        onSubmit={() => save.mutate({ id: editing?.id, body: form }, { onSuccess: () => setFormOpen(false) })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>Save</Button>
          </>
        }
      >
        <TextInput label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} />
        <TextInput label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} error={errors.description} />
        <Switch label="Active" description="Inactive categories are hidden when adding an expense." checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name ?? ''}?`}
        message="Only categories with no expenses can be deleted."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => remove.mutate(deleting!.id, { onSuccess: () => setDeleting(null) })}
      />
    </>
  )
}
