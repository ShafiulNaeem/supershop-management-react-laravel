import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, Ruler, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { statusOptions } from '@/lib/listParams'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { useCrud } from '@/lib/crud'
import type { Unit } from '@/lib/types'
import { useCan } from '@/stores/auth'

const blank = { name: '', short_name: '', allow_decimal: false, base_unit_id: '', conversion_factor: '', is_active: true }

export function UnitsPage() {
  const can = useCan()
  const { save, remove, errors, setErrors } = useCrud('units')
  const [editing, setEditing] = useState<Unit | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(blank)
  const [deleting, setDeleting] = useState<Unit | null>(null)

  const { data: allUnits } = useQuery({
    queryKey: ['units', 'all'],
    queryFn: async () => (await api.get<{ data: Unit[] }>('units', { params: { all: 1 } })).data.data,
    enabled: formOpen,
  })

  const openForm = (unit?: Unit) => {
    setErrors({})
    setEditing(unit ?? null)
    setForm(
      unit
        ? {
            name: unit.name,
            short_name: unit.short_name,
            allow_decimal: unit.allow_decimal,
            base_unit_id: unit.base_unit_id ? String(unit.base_unit_id) : '',
            conversion_factor: unit.base_unit_id ? String(Number(unit.conversion_factor)) : '',
            is_active: unit.is_active,
          }
        : blank,
    )
    setFormOpen(true)
  }

  const submit = () =>
    save.mutate(
      { id: editing?.id, body: { ...form, base_unit_id: form.base_unit_id || null, conversion_factor: form.conversion_factor || null } },
      { onSuccess: () => setFormOpen(false) },
    )

  const baseShort = allUnits?.find((u) => String(u.id) === form.base_unit_id)?.short_name

  const columns: Column<Unit>[] = [
    {
      header: 'Unit',
      sortKey: 'name',
      render: (u) => (
        <div>
          <p className="font-medium text-slate-900">{u.name}</p>
          <p className="text-xs text-slate-500">{u.short_name}</p>
        </div>
      ),
    },
    {
      header: 'Can sell part of it?',
      render: (u) => (u.allow_decimal ? <Badge tone="blue">Yes, e.g. 1.5</Badge> : <Badge>Whole only</Badge>),
    },
    {
      header: 'Conversion',
      render: (u) =>
        u.base_unit ? (
          <span className="text-slate-600">
            1 {u.short_name} = {Number(u.conversion_factor)} {u.base_unit.short_name}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    { header: 'Products', render: (u) => u.products_count ?? 0 },
    { header: 'Status', render: (u) => <StatusBadge active={u.is_active} /> },
  ]

  return (
    <>
      <PageHeader
        title="Units"
        description="How you count or weigh products: piece, kg, litre, box…"
        actions={
          can('units.create') && (
            <Button icon={<Plus className="size-4" />} onClick={() => openForm()}>
              Add unit
            </Button>
          )
        }
      />

      <DataTable<Unit>
        endpoint="units"
        exportPermission="units.export"
        noun="units"
        columns={columns}
        searchPlaceholder="Search by name, e.g. kg"
        filters={<FilterSelect param="is_active" label="All statuses" options={statusOptions} />}
        empty={
          <EmptyState
            icon={<Ruler className="size-7" />}
            title="No units yet"
            message="Add the units you sell in, such as piece or kilogram."
            action={can('units.create') && <Button onClick={() => openForm()}>Add your first unit</Button>}
          />
        }
        rowActions={(u) => (
          <>
            {can('units.edit') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => openForm(u)} />
            )}
            {can('units.delete') && (
              <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(u)} />
            )}
          </>
        )}
      />

      <Modal
        open={formOpen}
        title={editing ? `Edit ${editing.name}` : 'Add a unit'}
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {editing ? 'Save changes' : 'Add unit'}
            </Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Name" required placeholder="Kilogram" value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <TextInput
            label="Short name"
            required
            placeholder="kg"
            hint="Shown on invoices and lists"
            value={form.short_name}
            error={errors.short_name}
            onChange={(e) => setForm({ ...form, short_name: e.target.value })}
          />
        </div>
        <Switch
          label="Allow parts (decimals)"
          description="Turn on for things sold by weight or volume, like 1.5 kg of rice."
          checked={form.allow_decimal}
          onChange={(v) => setForm({ ...form, allow_decimal: v })}
        />
        <div className="rounded-xl bg-slate-50 p-4">
          <p className="mb-3 text-sm text-slate-600">
            <b>Optional:</b> link this unit to a smaller one, for example <i>1 box = 12 pcs</i>.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput label="Made of" value={form.base_unit_id} error={errors.base_unit_id} onChange={(e) => setForm({ ...form, base_unit_id: e.target.value })}>
              <option value="">Not linked</option>
              {allUnits
                ?.filter((u) => u.id !== editing?.id)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.short_name})
                  </option>
                ))}
            </SelectInput>
            <TextInput
              label="How many?"
              type="number"
              min="0"
              step="any"
              disabled={!form.base_unit_id}
              placeholder="12"
              hint={form.base_unit_id && form.conversion_factor ? `1 ${form.short_name || 'unit'} = ${form.conversion_factor} ${baseShort ?? ''}` : undefined}
              value={form.conversion_factor}
              error={errors.conversion_factor}
              onChange={(e) => setForm({ ...form, conversion_factor: e.target.value })}
            />
          </div>
        </div>
        <Switch label="Active" description="Turned-off units cannot be picked for new products." checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.name}?`}
        message="This cannot be undone. If products use this unit, it will not be deleted; turn it off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
