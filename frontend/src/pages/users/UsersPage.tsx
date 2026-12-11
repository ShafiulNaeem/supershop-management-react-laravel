import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, UserX, Users } from 'lucide-react'
import { useState } from 'react'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { statusOptions } from '@/lib/listParams'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader, StatusBadge } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import type { Role, StaffUser } from '@/lib/types'
import { useAuth, useCan } from '@/stores/auth'

const blank = { name: '', email: '', phone: '', password: '', role: '', is_active: true }

export function UsersPage() {
  const can = useCan()
  const fmt = useFormat()
  const me = useAuth((s) => s.user)
  const iAmAdmin = me?.roles.includes('Admin') ?? false
  const { save, remove, errors, setErrors } = useCrud('users', ['roles'])
  const [editing, setEditing] = useState<StaffUser | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(blank)
  const [turningOff, setTurningOff] = useState<StaffUser | null>(null)

  const { data: roles = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => (await api.get<{ data: Role[] }>('roles')).data.data,
  })
  // Only an Admin can hand out the Admin role (the server enforces this too).
  const roleChoices = roles.filter((r) => iAmAdmin || !r.is_admin)

  const openForm = (u?: StaffUser) => {
    setErrors({})
    setEditing(u ?? null)
    setForm(u ? { name: u.name, email: u.email, phone: u.phone ?? '', password: '', role: u.role ?? '', is_active: u.is_active } : blank)
    setFormOpen(true)
  }

  const columns: Column<StaffUser>[] = [
    {
      header: 'Name',
      sortKey: 'name',
      render: (u) => (
        <div>
          <p className="font-medium text-slate-900">
            {u.name} {u.id === me?.id && <span className="text-xs font-normal text-slate-400">(you)</span>}
          </p>
          <p className="text-xs text-slate-500">{u.email}</p>
        </div>
      ),
    },
    { header: 'Phone', render: (u) => u.phone ?? <span className="text-slate-400">—</span> },
    { header: 'Role', render: (u) => <Badge tone={u.role === 'Admin' ? 'blue' : 'grey'}>{u.role ?? 'No role'}</Badge> },
    { header: 'Since', sortKey: 'created_at', render: (u) => <span className="text-slate-600">{fmt.date(u.created_at)}</span> },
    { header: 'Status', render: (u) => <StatusBadge active={u.is_active} /> },
  ]

  return (
    <>
      <PageHeader
        title="Staff"
        description="People who can log in. What each person can do depends on their role."
        actions={
          can('users.create') && (
            <Button icon={<Plus className="size-4" />} onClick={() => openForm()}>
              Add staff
            </Button>
          )
        }
      />

      <DataTable<StaffUser>
        endpoint="users"
        exportPermission="users.export"
        noun="staff"
        columns={columns}
        searchPlaceholder="Search by name, email or phone"
        filters={
          <>
            <FilterSelect param="role" label="All roles" options={roles.map((r) => ({ value: r.name, label: r.name }))} />
            <FilterSelect param="is_active" label="All statuses" options={statusOptions} />
          </>
        }
        empty={<EmptyState icon={<Users className="size-7" />} title="No staff yet" message="Add the people who work in your shop." />}
        rowActions={(u) => (
          <>
            {can('users.edit') && (iAmAdmin || u.role !== 'Admin') && (
              <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => openForm(u)} />
            )}
            {can('users.delete') && u.is_active && u.id !== me?.id && (iAmAdmin || u.role !== 'Admin') && (
              <IconButton tone="red" icon={<UserX />} label="Turn off" onClick={() => setTurningOff(u)} />
            )}
          </>
        )}
      />

      <Modal
        open={formOpen}
        title={editing ? `Edit ${editing.name}` : 'Add a staff member'}
        onClose={() => setFormOpen(false)}
        onSubmit={() => save.mutate({ id: editing?.id, body: { ...form, phone: form.phone || null } }, { onSuccess: () => setFormOpen(false) })}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              {editing ? 'Save changes' : 'Create account'}
            </Button>
          </>
        }
      >
        <TextInput label="Full name" required value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Email" required type="email" value={form.email} error={errors.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <TextInput
            label="Phone"
            placeholder="01XXXXXXXXX"
            hint="They can log in with this too"
            value={form.phone}
            error={errors.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </div>
        <TextInput
          label={editing ? 'New password' : 'Password'}
          required={!editing}
          type="password"
          autoComplete="new-password"
          hint={editing ? 'Leave empty to keep the current password' : 'At least 8 characters'}
          value={form.password}
          error={errors.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <SelectInput label="Role" required hint="Decides what this person can see and do" value={form.role} error={errors.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
          <option value="">Choose a role</option>
          {roleChoices.map((r) => (
            <option key={r.id} value={r.name}>
              {r.name}
            </option>
          ))}
        </SelectInput>
        {editing?.id !== me?.id && (
          <Switch label="Can log in" description="Turn off when someone leaves. Their past work stays in the records." checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
        )}
      </Modal>

      <ConfirmDialog
        open={!!turningOff}
        title={`Turn off ${turningOff?.name}?`}
        message="They will be logged out and cannot log in again. Everything they did stays in the records. You can turn the account back on later."
        confirmLabel="Turn off account"
        loading={remove.isPending}
        onClose={() => setTurningOff(null)}
        onConfirm={() => turningOff && remove.mutate(turningOff.id, { onSettled: () => setTurningOff(null) })}
      />
    </>
  )
}
