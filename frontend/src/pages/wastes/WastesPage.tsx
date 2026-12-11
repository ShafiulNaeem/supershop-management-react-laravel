import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Image, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { DataTable, DateRangeFilter, FilterSelect, type Column } from '@/components/DataTable'
import { ProductPicker } from '@/components/ProductPicker'
import { Button, IconButton } from '@/components/ui/Button'
import { Badge, EmptyState, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Field'
import { FileInput } from '@/components/ui/FileInput'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import { todayISO } from '@/lib/options'
import type { Product } from '@/lib/types'
import { storageUrl } from '@/lib/env'
import { WASTE_REASONS } from '@/lib/labels'
import { useCan } from '@/stores/auth'
import { toast } from '@/stores/toast'

interface Waste {
  id: number
  reference_no: string
  waste_date: string
  product: { name: string; sku: string; unit?: { short_name: string } } | null
  batch: { batch_no: string | null; expiry_date: string | null } | null
  quantity: string
  total_cost: string
  reason: string
  note: string | null
  image: string | null
  creator: { name: string } | null
}

function WasteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const { qty, date } = useFormat()
  const [product, setProduct] = useState<Product | null>(null)
  const [image, setImage] = useState<File | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [form, setForm] = useState({ batch_id: '', waste_date: todayISO(), quantity: '', reason: 'damaged', note: '' })
  const detail = useQuery({
    queryKey: ['products', product?.id, 'detail'],
    queryFn: async () => (await api.get<{ data: Product }>(`products/${product!.id}`)).data.data,
    enabled: !!product,
  }).data
  const batches = detail?.batches?.filter((b) => Number(b.quantity_remaining) > 0) ?? []

  const save = useMutation({
    mutationFn: async () => {
      const body = new FormData()
      body.append('product_id', String(product?.id ?? ''))
      Object.entries(form).forEach(([k, v]) => v && body.append(k, v))
      if (image) body.append('image', image)
      return (await api.post<{ message: string }>('wastes', body)).data
    },
    onMutate: () => setErrors({}),
    onSuccess: (res) => {
      toast.success(res.message)
      ;['wastes', 'stock', 'products'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
      setProduct(null)
      setImage(null)
      setForm({ ...form, batch_id: '', quantity: '', note: '' })
      onClose()
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })

  return (
    <Modal
      open={open}
      size="lg"
      title="Record waste"
      description="Damaged, rotten, broken or expired goods. Stock goes down and the loss is counted at cost."
      onClose={onClose}
      onSubmit={() => save.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" loading={save.isPending} disabled={!product}>Save waste</Button>
        </>
      }
    >
      {product ? (
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <span><b>{product.name}</b> · in stock {qty(detail?.stock_qty ?? product.stock_qty)} {product.unit?.short_name}</span>
          <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setProduct(null)}>Change</button>
        </div>
      ) : (
        <ProductPicker onPick={setProduct} activeOnly={false} autoFocus />
      )}
      {errors.product_id && <p className="text-sm text-red-600">{errors.product_id}</p>}
      {batches.length > 0 && (
        <SelectInput label="Batch" hint="Which batch was wasted" value={form.batch_id} error={errors.batch_id} onChange={set('batch_id')}>
          <option value="">{batches.length > 1 ? 'Choose batch…' : 'Automatic'}</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.batch_no || `Batch #${b.id}`} · {qty(b.quantity_remaining)} left{b.expiry_date ? ` · expires ${date(b.expiry_date)}` : ''}{b.is_expired ? ' (EXPIRED)' : ''}
            </option>
          ))}
        </SelectInput>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput label="Quantity" type="number" min="0" step="any" required value={form.quantity} error={errors.quantity ?? errors.stock} onChange={set('quantity')} />
        <SelectInput label="Reason" value={form.reason} error={errors.reason} onChange={set('reason')}>
          {Object.entries(WASTE_REASONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </SelectInput>
        <TextInput label="Date" type="date" max={todayISO()} value={form.waste_date} error={errors.waste_date} onChange={set('waste_date')} />
      </div>
      <TextArea label="Note" value={form.note} onChange={set('note')} />
      <FileInput label="Photo (optional)" accept="image/*" hint="A picture of the damaged goods" file={image} onChange={setImage} error={errors.image} />
    </Modal>
  )
}

export function WastesPage() {
  const can = useCan()
  const { money, qty, date } = useFormat()
  const { remove } = useCrud('wastes', ['stock', 'products'])
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState<Waste | null>(null)

  const columns: Column<Waste>[] = [
    { header: 'Date', sortKey: 'waste_date', render: (w) => (<div><p>{date(w.waste_date)}</p><p className="font-mono text-xs text-slate-500">{w.reference_no}</p></div>) },
    { header: 'Product', render: (w) => (<div><p className="font-medium text-slate-900">{w.product?.name}</p>{w.batch?.batch_no && <p className="text-xs text-slate-500">Batch {w.batch.batch_no}</p>}</div>) },
    { header: 'Quantity', sortKey: 'quantity', className: 'text-right', render: (w) => `${qty(w.quantity)} ${w.product?.unit?.short_name ?? ''}` },
    { header: 'Reason', render: (w) => (<div><Badge tone={w.reason === 'expired' ? 'amber' : 'red'}>{WASTE_REASONS[w.reason] ?? w.reason}</Badge>{w.note && <p className="mt-1 text-xs text-slate-500">{w.note}</p>}</div>) },
    { header: 'Loss', sortKey: 'total_cost', className: 'text-right', render: (w) => <span className="font-medium text-red-600">{money(w.total_cost)}</span> },
    { header: 'Photo', render: (w) => (w.image ? <a href={storageUrl(w.image)} target="_blank" rel="noreferrer" className="text-brand-700" onClick={(e) => e.stopPropagation()}><Image className="size-4" /></a> : '—') },
    { header: 'By', render: (w) => w.creator?.name },
  ]

  return (
    <>
      <PageHeader
        title="Waste"
        description="Goods thrown away. Each entry lowers stock and shows as a loss in Profit & Loss."
        actions={can('wastes.create') && <Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>Record waste</Button>}
      />
      <DataTable<Waste>
        endpoint="wastes"
        exportPermission="wastes.export"
        noun="waste entries"
        columns={columns}
        searchPlaceholder="Search product or reference"
        summary={(s) => (
          <StatGrid>
            <StatCard label="Entries" value={s.count} />
            <StatCard label="Total loss" value={money(s.total_cost)} tone="red" />
          </StatGrid>
        )}
        filters={
          <>
            <DateRangeFilter />
            <FilterSelect param="reason" label="All reasons" options={Object.entries(WASTE_REASONS).map(([value, label]) => ({ value, label }))} />
          </>
        }
        empty={<EmptyState icon={<Trash2 className="size-7" />} title="No waste recorded" message="Good news! When goods are damaged or expire, record them here." />}
        rowActions={(w) =>
          can('wastes.delete') && (
            <IconButton tone="red" icon={<Trash2 />} label="Undo this entry" onClick={() => setDeleting(w)} />
          )
        }
      />
      <WasteModal open={open} onClose={() => setOpen(false)} />
      <ConfirmDialog
        open={!!deleting}
        title="Undo this waste entry?"
        message="The quantity goes back into stock (same batch). Use this only for a wrong entry."
        confirmLabel="Yes, undo"
        loading={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
      />
    </>
  )
}
