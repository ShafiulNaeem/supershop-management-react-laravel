import { useQuery } from '@tanstack/react-query'
import { Pencil, Plus, TicketPercent, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { DataTable, FilterSelect, type Column } from '@/components/DataTable'
import { ProductPicker } from '@/components/ProductPicker'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import { useLookups } from '@/lib/lookups'
import type { PromoCode } from '@/lib/types'
import { useCan } from '@/stores/auth'

const blank = {
  code: '', description: '', type: 'percent', value: '', max_discount: '', min_amount: '', applies_to: 'all',
  category_ids: [] as number[], product_ids: [] as number[], starts_at: '', ends_at: '', usage_limit: '', per_customer_limit: '', is_active: true,
}

/** "2026-12-10T18:00:00Z" → value for <input type="datetime-local"> in local time. */
function toLocalInput(iso: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function promoState(p: PromoCode): { label: string; tone: 'green' | 'grey' | 'amber' | 'red' | 'blue' } {
  const now = Date.now()
  if (!p.is_active) return { label: 'Off', tone: 'grey' }
  if (p.ends_at && new Date(p.ends_at).getTime() < now) return { label: 'Ended', tone: 'red' }
  if (p.starts_at && new Date(p.starts_at).getTime() > now) return { label: 'Scheduled', tone: 'blue' }
  if (p.usage_limit !== null && p.used_count >= p.usage_limit) return { label: 'Used up', tone: 'amber' }
  return { label: 'Running', tone: 'green' }
}

export function PromoCodesPage() {
  const can = useCan()
  const { money, date } = useFormat()
  const { categories } = useLookups()
  const { save, remove, errors, setErrors } = useCrud('promo-codes')
  const [editing, setEditing] = useState<PromoCode | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(blank)
  const [productNames, setProductNames] = useState<Record<number, string>>({})
  const [deleting, setDeleting] = useState<PromoCode | null>(null)

  const detail = useQuery({
    queryKey: ['promo-codes', editing?.id, 'products'],
    queryFn: async () => (await api.get<{ data: { products: { id: number; name: string }[] } }>(`promo-codes/${editing!.id}`)).data.data.products,
    enabled: !!editing && formOpen && editing.applies_to === 'product',
  }).data
  const names: Record<number, string> = { ...Object.fromEntries((detail ?? []).map((p) => [p.id, p.name])), ...productNames }

  const open = (p?: PromoCode) => {
    setErrors({})
    setEditing(p ?? null)
    setProductNames({})
    setForm(
      p
        ? {
            code: p.code, description: p.description ?? '', type: p.type, value: String(Number(p.value)),
            max_discount: p.max_discount ? String(Number(p.max_discount)) : '', min_amount: Number(p.min_amount) ? String(Number(p.min_amount)) : '',
            applies_to: p.applies_to, category_ids: p.category_ids ?? [], product_ids: p.product_ids ?? [],
            starts_at: toLocalInput(p.starts_at), ends_at: toLocalInput(p.ends_at),
            usage_limit: p.usage_limit ? String(p.usage_limit) : '', per_customer_limit: p.per_customer_limit ? String(p.per_customer_limit) : '', is_active: p.is_active,
          }
        : blank,
    )
    setFormOpen(true)
  }
  const nullify = (v: string) => (v === '' ? null : v)
  const submit = () =>
    save.mutate(
      {
        id: editing?.id,
        body: {
          ...form,
          max_discount: nullify(form.max_discount), min_amount: form.min_amount || 0,
          starts_at: nullify(form.starts_at), ends_at: nullify(form.ends_at),
          usage_limit: nullify(form.usage_limit), per_customer_limit: nullify(form.per_customer_limit),
        },
      },
      { onSuccess: () => setFormOpen(false) },
    )
  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  const columns: Column<PromoCode>[] = [
    { header: 'Code', sortKey: 'code', render: (p) => (<div><p className="font-mono font-semibold text-slate-900">{p.code}</p>{p.description && <p className="text-xs text-slate-500">{p.description}</p>}</div>) },
    {
      header: 'Discount', sortKey: 'value',
      render: (p) => (<div><p>{p.type === 'percent' ? `${Number(p.value)}% off` : `${money(p.value)} off`}</p><p className="text-xs text-slate-500">{[p.max_discount && `max ${money(p.max_discount)}`, Number(p.min_amount) > 0 && `bill ≥ ${money(p.min_amount)}`].filter(Boolean).join(' · ') || 'No conditions'}</p></div>),
    },
    { header: 'On', render: (p) => ({ all: 'Whole bill', category: `${p.category_ids?.length ?? 0} categories`, product: `${p.product_ids?.length ?? 0} products` })[p.applies_to] },
    { header: 'When', render: (p) => <span className="text-sm text-slate-600">{p.starts_at ? date(p.starts_at, true) : 'Now'} → {p.ends_at ? date(p.ends_at, true) : 'No end'}</span> },
    { header: 'Used', sortKey: 'used_count', render: (p) => (<div><p>{p.used_count}{p.usage_limit ? ` / ${p.usage_limit}` : ''}</p><p className="text-xs text-slate-500">{money(p.sales_sum_promo_discount ?? 0)} given</p></div>) },
    { header: 'Status', render: (p) => { const s = promoState(p); return <Badge tone={s.tone}>{s.label}</Badge> } },
  ]

  return (
    <>
      <PageHeader
        title="Promo codes"
        description="Codes customers give at the counter for a discount."
        actions={can('promo_codes.create') && <Button icon={<Plus className="size-4" />} onClick={() => open()}>New promo code</Button>}
      />
      <DataTable<PromoCode>
        endpoint="promo-codes"
        exportPermission="promo_codes.export"
        noun="promo codes"
        columns={columns}
        searchPlaceholder="Search code or description"
        filters={
          <>
            <FilterSelect param="state" label="Any time" options={[{ value: 'running', label: 'Running now' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'expired', label: 'Ended' }]} />
            <FilterSelect param="type" label="Any type" options={[{ value: 'percent', label: 'Percent' }, { value: 'fixed', label: 'Fixed amount' }]} />
          </>
        }
        empty={<EmptyState icon={<TicketPercent className="size-7" />} title="No promo codes" message="Create a code like EID10 for 10% off during a festival." action={can('promo_codes.create') && <Button onClick={() => open()}>Create a code</Button>} />}
        rowActions={(p) => (
          <>
            {can('promo_codes.edit') && <IconButton tone="blue" icon={<Pencil />} label="Edit" onClick={() => open(p)} />}
            {can('promo_codes.delete') && <IconButton tone="red" icon={<Trash2 />} label="Delete" onClick={() => setDeleting(p)} />}
          </>
        )}
      />
      <Modal
        open={formOpen}
        size="lg"
        title={editing ? `Edit ${editing.code}` : 'New promo code'}
        onClose={() => setFormOpen(false)}
        onSubmit={submit}
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>{editing ? 'Save changes' : 'Create code'}</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Code" required placeholder="EID10" hint="Letters and numbers, no spaces" value={form.code} error={errors.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
          <TextInput label="Description" placeholder="Eid festival offer" value={form.description} error={errors.description} onChange={set('description')} />
          <SelectInput label="Discount type" value={form.type} onChange={set('type')}>
            <option value="percent">Percent of the bill (%)</option>
            <option value="fixed">Fixed amount</option>
          </SelectInput>
          <TextInput label={form.type === 'percent' ? 'Percent off' : 'Amount off'} type="number" min="0" step="any" required value={form.value} error={errors.value} onChange={set('value')} />
          <TextInput label="Maximum discount" type="number" min="0" step="any" hint="Empty = no cap" value={form.max_discount} error={errors.max_discount} onChange={set('max_discount')} />
          <TextInput label="Minimum bill" type="number" min="0" step="any" hint="Bill must be at least this" value={form.min_amount} error={errors.min_amount} onChange={set('min_amount')} />
        </div>
        <SelectInput label="Applies to" value={form.applies_to} onChange={set('applies_to')}>
          <option value="all">The whole bill</option>
          <option value="category">Only some categories</option>
          <option value="product">Only some products</option>
        </SelectInput>
        {form.applies_to === 'category' && (
          <div>
            <div className="flex flex-wrap gap-2">
              {categories.map((c) => {
                const on = form.category_ids.includes(c.id)
                return (
                  <button key={c.id} type="button" onClick={() => setForm({ ...form, category_ids: on ? form.category_ids.filter((x) => x !== c.id) : [...form.category_ids, c.id] })}
                    className={`rounded-full px-3 py-1.5 text-sm ring-1 ${on ? 'bg-brand-50 text-brand-800 ring-brand-300' : 'text-slate-600 ring-slate-200'}`}>
                    {c.name}
                  </button>
                )
              })}
            </div>
            {errors.category_ids && <p className="mt-1 text-sm text-red-600">{errors.category_ids}</p>}
          </div>
        )}
        {form.applies_to === 'product' && (
          <div className="space-y-2">
            <ProductPicker onPick={(p) => { if (!form.product_ids.includes(p.id)) { setForm({ ...form, product_ids: [...form.product_ids, p.id] }); setProductNames({ ...productNames, [p.id]: p.name }) } }} />
            <div className="flex flex-wrap gap-2">
              {form.product_ids.map((id) => (
                <span key={id} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-800">
                  {names[id] ?? `#${id}`}
                  <button type="button" aria-label="Remove" onClick={() => setForm({ ...form, product_ids: form.product_ids.filter((x) => x !== id) })}><X className="size-3.5" /></button>
                </span>
              ))}
            </div>
            {errors.product_ids && <p className="text-sm text-red-600">{errors.product_ids}</p>}
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="Starts" type="datetime-local" hint="Empty = from now" value={form.starts_at} error={errors.starts_at} onChange={set('starts_at')} />
          <TextInput label="Ends" type="datetime-local" hint="Empty = no end" value={form.ends_at} error={errors.ends_at} onChange={set('ends_at')} />
          <TextInput label="Total uses allowed" type="number" min="1" hint="Empty = unlimited" value={form.usage_limit} error={errors.usage_limit} onChange={set('usage_limit')} />
          <TextInput label="Uses per customer" type="number" min="1" hint="Needs the customer chosen at POS" value={form.per_customer_limit} error={errors.per_customer_limit} onChange={set('per_customer_limit')} />
        </div>
        <Switch label="Active" checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} />
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.code}?`}
        message="Codes already used on bills are kept for the reports; turn them off instead."
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
