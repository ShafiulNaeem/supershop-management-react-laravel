import { Pencil, Plus, Tags, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { statusOptions, useListParams } from '@/lib/listParams'
import { Button, IconButton } from '@/components/ui/Button'
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { useCrud } from '@/lib/crud'
import { useLookups } from '@/lib/lookups'
import type { Subcategory } from '@/lib/types'
import { useCan } from '@/stores/auth'

export function SubcategoriesPage() {
  const can = useCan()
  const { get } = useListParams()
  const { categories } = useLookups()
  const { save, remove, errors, setErrors } = useCrud('subcategories')
  const [editing, setEditing] = useState<Subcategory | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState({ category_id: '', name: '', is_active: true })
  const [deleting, setDeleting] = useState<Subcategory | null>(null)

  const openForm = (s?: Subcategory) => {
    setErrors({})
    setEditing(s ?? null)
    // A new subcategory starts in the category the list is filtered to.
    setForm(s ? { category_id: String(s.category_id), name: s.name, is_active: s.is_active } : { category_id: get('category_id'), name: '', is_active: true })
    setFormOpen(true)
  }

  const columns: Column<Subcategory>[] = [
    { header: 'Subcategory', sortKey: 'name', render: (s) => <span className="font-medium text-slate-900">{s.name}</span> },
    { header: 'Category', render: (s) => <span className="text-slate-600">{s.category?.name}</span> },
    {
      header: 'Products',
      sortKey: 'products_count',
      render: (s) => (
        <Link to={`/products?subcategory_id=${s.id}`} className="text-brand-700 hover:underline">
          {s.products_count ?? 0}
        </Link>
      ),
    },
    { header: 'Status', render: (s) => <StatusBadge active={s.is_active} /> },
  ]

  return (
    <>
      <PageHeader
        title="Subcategories"
        description="Smaller groups inside a category, like Rice inside Grocery. They are optional for products."
        actions={
          can('subcategories.create') && (
            <Button icon={<Plus className="size-4" />} onClick={() => openForm()}>
              Add subcategory
            </Button>
          )
        }
      />

      <DataTable<Subcategory>
        endpoint="subcategories"
        exportPermission="subcategories.export"
        noun="subcategories"
        columns={columns}
        searchPlaceholder="Search subcategory or category name"
        filters={
          <>
            <FilterSelect param="category_id" label="All categories" options={categories.map((c) => ({ value: String(c.id), label: c.name }))} />
            <FilterSelect param="is_active" label="All statuses" options={statusOptions} />
          </>
        }
        empty={
          <EmptyState
            icon={<Tags className="size-7" />}
            title="No subcategories yet"
            message="Subcategories are optional. Add them when a category gets too big to browse."
            action={can('subcategories.create') && <Button onClick={() => openForm()}>Add a subcategory</Button>}
          />
        }
        rowActions={(s) => (
          <>
            {can('subcategories.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => openForm(s)} />
            )}
            {can('subcategories.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(s)} />
            )}
          </>
        )}
      />

      <Modal
        open={formOpen}
        title={editing ? `Edit ${editing.name}` : 'Add a subcategory'}
        onClose={() => setFormOpen(false)}
        onSubmit={() => save.mutate({ id: editing?.id, body: form }, { onSuccess: () => setFormOpen(false) })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {editing ? 'Save changes' : 'Add subcategory'}
            </Button>
          </>
        }
      >
        <SelectInput label="Inside which category?" required value={form.category_id} error={errors.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
          <option value="">Choose a category</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </SelectInput>
        <TextInput label="Subcategory name" required placeholder="Rice" value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Switch label="Active" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="This cannot be undone. A subcategory with products will not be deleted; turn it off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
