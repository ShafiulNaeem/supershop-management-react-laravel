import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Check, Loader2, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Badge, Card, PageHeader } from '@/components/ui/Feedback'
import { TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { useCrud } from '@/lib/crud'
import type { PermissionModule, Role } from '@/lib/types'
import { useCan } from '@/stores/auth'

/** AUTH-04: pick a role on the left, tick what it may do on the right. */
export function RolesPage() {
  const can = useCan()
  const { save, remove, errors, setErrors } = useCrud('roles')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [checked, setChecked] = useState<string[]>([])
  const [name, setName] = useState('')
  const [newOpen, setNewOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [deleting, setDeleting] = useState<Role | null>(null)

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => (await api.get<{ data: Role[] }>('roles')).data.data,
  })
  const { data: modules = [] } = useQuery({
    queryKey: ['permissions'],
    queryFn: async () => (await api.get<{ data: PermissionModule[] }>('permissions')).data.data,
  })

  const selected = roles.find((r) => r.id === selectedId) ?? roles[0]
  // Reset the editor whenever another role is picked or the saved role comes back from the server.
  const selectedKey = selected ? `${selected.id}:${selected.name}:${selected.permissions.join()}` : ''
  const [loadedKey, setLoadedKey] = useState('')
  if (selected && loadedKey !== selectedKey) {
    setLoadedKey(selectedKey)
    setChecked(selected.permissions)
    setName(selected.name)
  }

  const locked = !selected || selected.is_admin || !can('roles.edit')
  const dirty = !!selected && (name !== selected.name || [...checked].sort().join() !== [...selected.permissions].sort().join())

  const toggle = (perm: string) => setChecked((c) => (c.includes(perm) ? c.filter((p) => p !== perm) : [...c, perm]))
  const toggleModule = (m: PermissionModule) => {
    const names = m.permissions.map((p) => p.name)
    const all = names.every((n) => checked.includes(n))
    setChecked((c) => (all ? c.filter((p) => !names.includes(p)) : [...new Set([...c, ...names])]))
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
        <Loader2 className="size-5 animate-spin" /> Loading roles…
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="Roles & permissions"
        description="A role is a set of things a person is allowed to do. Give each staff member one role."
        actions={
          can('roles.create') && (
            <Button
              icon={<Plus className="size-4" />}
              onClick={() => {
                setErrors({})
                setNewName('')
                setNewOpen(true)
              }}
            >
              New role
            </Button>
          )
        }
      />

      <div className="grid gap-6 lg:grid-cols-4">
        <Card className="h-fit p-2">
          {roles.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedId(r.id)}
              className={clsx(
                'flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm',
                r.id === selected?.id ? 'bg-brand-50 font-medium text-brand-800' : 'text-slate-700 hover:bg-slate-50',
              )}
            >
              <span className="flex items-center gap-2">
                {r.is_admin && <ShieldCheck className="size-4 text-brand-600" />}
                {r.name}
              </span>
              <span className="text-xs text-slate-400">
                {r.users_count} {r.users_count === 1 ? 'person' : 'people'}
              </span>
            </button>
          ))}
        </Card>

        {selected && (
          <div className="space-y-4 lg:col-span-3">
            <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-end">
              <div className="flex-1">
                <TextInput label="Role name" value={name} disabled={locked} error={errors.name} onChange={(e) => setName(e.target.value)} />
              </div>
              {!locked && (
                <div className="flex gap-2">
                  {can('roles.delete') && (
                    <Button variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(selected)}>
                      Delete
                    </Button>
                  )}
                  <Button disabled={!dirty} loading={save.isPending} onClick={() => save.mutate({ id: selected.id, body: { name, permissions: checked } })}>
                    Save changes
                  </Button>
                </div>
              )}
            </Card>

            {selected.is_admin && (
              <div className="rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800 ring-1 ring-brand-200">
                The Admin role can always do everything. It cannot be changed or deleted.
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              {modules.map((m) => {
                const count = m.permissions.filter((p) => checked.includes(p.name)).length
                return (
                  <Card key={m.module} className="p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-medium text-slate-900">{m.label}</h3>
                      {!locked ? (
                        <button type="button" onClick={() => toggleModule(m)} className="text-xs font-medium text-brand-700 hover:underline">
                          {count === m.permissions.length ? 'Clear all' : 'Allow all'}
                        </button>
                      ) : (
                        <Badge tone={count ? 'green' : 'grey'}>
                          {count}/{m.permissions.length}
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {m.permissions.map((p) => {
                        const on = checked.includes(p.name)
                        return (
                          <button
                            key={p.name}
                            type="button"
                            disabled={locked}
                            onClick={() => toggle(p.name)}
                            aria-pressed={on}
                            className={clsx(
                              'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors disabled:cursor-default',
                              on ? 'bg-brand-500 text-ink ring-brand-500' : 'bg-card text-slate-600 ring-slate-300 hover:ring-slate-400',
                            )}
                          >
                            {on && <Check className="size-3.5" />}
                            {p.label}
                          </button>
                        )
                      })}
                    </div>
                  </Card>
                )
              })}
            </div>
          </div>
        )}
      </div>

      <Modal
        open={newOpen}
        title="New role"
        description="Name it after the job, like Store keeper. You will choose its permissions next."
        onClose={() => setNewOpen(false)}
        onSubmit={() =>
          save.mutate(
            { body: { name: newName, permissions: [] } },
            {
              onSuccess: (res) => {
                setNewOpen(false)
                setSelectedId((res.data as Role).id)
              },
            },
          )
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setNewOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Create role
            </Button>
          </>
        }
      >
        <TextInput label="Role name" required autoFocus value={newName} error={errors.name} onChange={(e) => setNewName(e.target.value)} />
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title={`Delete the ${deleting?.name} role?`}
        message="Only roles that nobody uses can be deleted. Move its staff to another role first."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSettled: () => {
              setDeleting(null)
              setSelectedId(null)
            },
          })
        }
      />
    </>
  )
}
