import { FolderTree, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { statusOptions } from '@/lib/listParams'
import { Button, IconButton } from '@/components/ui/Button'
import { EmptyState, PageHeader, StatusBadge } from '@/components/ui/Feedback'
import { Switch, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { useCrud } from '@/lib/crud'
import type { Category } from '@/lib/types'
import { useCan } from '@/stores/auth'

export function CategoriesPage() {
  const can = useCan()
  const { save, remove, errors, setErrors } = useCrud('categories')
  const [editing, setEditing] = useState<Category | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState({ name: '', is_active: true })
  const [deleting, setDeleting] = useState<Category | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [removeImage, setRemoveImage] = useState(false)

  const openForm = (c?: Category) => {
    setErrors({})
    setEditing(c ?? null)
    setForm(c ? { name: c.name, is_active: c.is_active } : { name: '', is_active: true })
    setImage(null)
    setPreview(c?.image_url ?? null)
    setRemoveImage(false)
    setFormOpen(true)
  }

  const submit = () => {
    const body = new FormData()
    body.append('name', form.name)
    body.append('is_active', form.is_active ? '1' : '0')
    if (image) body.append('image', image)
    if (removeImage) body.append('remove_image', '1')
    save.mutate({ id: editing?.id, body }, { onSuccess: () => setFormOpen(false) })
  }

  const columns: Column<Category>[] = [
    {
      header: 'Category',
      sortKey: 'name',
      render: (c) => (
        <div className="flex items-center gap-3">
          {c.image_url ? (
            <img src={c.image_url} alt="" className="size-9 rounded-lg object-cover ring-1 ring-slate-200" />
          ) : (
            <div className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
              <FolderTree className="size-4" />
            </div>
          )}
          <span className="font-medium text-slate-900">{c.name}</span>
        </div>
      ),
    },
    {
      header: 'Subcategories',
      render: (c) => (
        <Link to={`/subcategories?category_id=${c.id}`} className="text-brand-700 hover:underline">
          {c.subcategories_count ?? 0}
        </Link>
      ),
    },
    {
      header: 'Products',
      sortKey: 'products_count',
      render: (c) => (
        <Link to={`/products?category_id=${c.id}`} className="text-brand-700 hover:underline">
          {c.products_count ?? 0}
        </Link>
      ),
    },
    { header: 'Status', render: (c) => <StatusBadge active={c.is_active} /> },
  ]

  return (
    <>
      <PageHeader
        title="Categories"
        description="Groups that make products easy to find, like Grocery, Drinks or Cosmetics."
        actions={
          can('categories.create') && (
            <Button icon={<Plus className="size-4" />} onClick={() => openForm()}>
              Add category
            </Button>
          )
        }
      />

      <DataTable<Category>
        endpoint="categories"
        exportPermission="categories.export"
        noun="categories"
        columns={columns}
        searchPlaceholder="Search categories"
        filters={<FilterSelect param="is_active" label="All statuses" options={statusOptions} />}
        empty={
          <EmptyState
            icon={<FolderTree className="size-7" />}
            title="No categories yet"
            message="Start with a few big groups. You can add subcategories inside them later."
            action={can('categories.create') && <Button onClick={() => openForm()}>Add your first category</Button>}
          />
        }
        rowActions={(c) => (
          <>
            {can('categories.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => openForm(c)} />
            )}
            {can('categories.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(c)} />
            )}
          </>
        )}
      />

      <Modal
        open={formOpen}
        title={editing ? `Edit ${editing.name}` : 'Add a category'}
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {editing ? 'Save changes' : 'Add category'}
            </Button>
          </>
        }
      >
        <TextInput label="Category name" required autoFocus placeholder="Grocery" value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Switch label="Active" description="Turned-off categories are hidden when adding products." checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
        <div className="flex items-center gap-4">
          {preview ? (
            <img src={preview} alt="" className="size-16 rounded-xl object-cover ring-1 ring-slate-200" />
          ) : (
            <div className="flex size-16 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
              <ImagePlus className="size-6" />
            </div>
          )}
          <div className="space-y-1">
            <label className="relative inline-flex cursor-pointer items-center rounded-lg bg-card px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50">
              {preview ? 'Change picture' : 'Add a picture (optional)'}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null
                  setImage(file)
                  setRemoveImage(false)
                  if (file) setPreview(URL.createObjectURL(file))
                }}
              />
            </label>
            {preview && (
              <button type="button" className="block text-xs text-red-600 hover:underline" onClick={() => { setImage(null); setPreview(null); setRemoveImage(true) }}>
                Remove picture
              </button>
            )}
            {errors.image && <p className="text-sm text-red-600">{errors.image}</p>}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="This cannot be undone. A category that has products or subcategories will not be deleted; turn it off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
