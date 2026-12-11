import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { ProductPicker } from '@/components/ProductPicker'
import { Button } from '@/components/ui/Button'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { todayISO } from '@/lib/options'
import type { Product } from '@/lib/types'
import { toast } from '@/stores/toast'

/** INV-03: correct the stock count, with a reason. */
export function StockAdjustModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const { qty, money, date } = useFormat()
  const [product, setProduct] = useState<Product | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [form, setForm] = useState({ direction: 'in', quantity: '', reason: 'count_difference', adjustment_date: todayISO(), unit_cost: '', batch_id: '', batch_no: '', expiry_date: '', note: '' })
  const options = useQuery({
    queryKey: ['stock', 'options'],
    queryFn: async () => (await api.get<{ adjust_reasons: Record<string, string> }>('stock/options')).data,
    enabled: open,
  }).data
  const detail = useQuery({
    queryKey: ['products', product?.id, 'detail'],
    queryFn: async () => (await api.get<{ data: Product }>(`products/${product!.id}`)).data.data,
    enabled: !!product,
  }).data

  const save = useMutation({
    mutationFn: async () => (await api.post<{ message: string }>('stock/adjustments', { ...form, product_id: product?.id, batch_id: form.batch_id || null, unit_cost: form.unit_cost || null })).data,
    onMutate: () => setErrors({}),
    onSuccess: (res) => {
      toast.success(res.message)
      ;['stock', 'products'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
      setProduct(null)
      setForm({ ...form, quantity: '', note: '', batch_id: '', batch_no: '', expiry_date: '', unit_cost: '' })
      onClose()
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const batches = detail?.batches?.filter((b) => Number(b.quantity_remaining) > 0) ?? []

  return (
    <Modal
      open={open}
      size="lg"
      title="Correct stock"
      description="For counting differences, lost goods, or opening stock. Damaged or expired goods go to Waste."
      onClose={onClose}
      onSubmit={() => save.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending} disabled={!product}>Save correction</Button>
        </>
      }
    >
      {product ? (
        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
          <span>
            <b>{product.name}</b> · now {qty(detail?.stock_qty ?? product.stock_qty)} {product.unit?.short_name}
          </span>
          <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setProduct(null)}>Change</button>
        </div>
      ) : (
        <ProductPicker onPick={setProduct} activeOnly={false} autoFocus />
      )}
      <div className="grid grid-cols-2 gap-2">
        {[
          ['in', 'Add stock (+)'],
          ['out', 'Remove stock (−)'],
        ].map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => setForm({ ...form, direction: v, reason: v === 'in' ? 'count_difference' : 'count_difference' })}
            className={`rounded-xl px-4 py-3 text-sm font-medium ring-1 ${form.direction === v ? (v === 'in' ? 'bg-brand-50 text-brand-800 ring-brand-300' : 'bg-red-50 text-red-800 ring-red-300') : 'ring-slate-200 text-slate-600'}`}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput label="Quantity" type="number" min="0" step="any" required value={form.quantity} error={errors.quantity ?? errors.stock} onChange={set('quantity')} />
        <SelectInput label="Reason" value={form.reason} error={errors.reason} onChange={set('reason')}>
          {Object.entries(options ?? {}).length === 0 && <option value="count_difference">Count difference</option>}
          {Object.entries(options?.adjust_reasons ?? {})
            .filter(([k]) => form.direction === 'in' || !['found', 'opening'].includes(k))
            .map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
        </SelectInput>
        <TextInput label="Date" type="date" max={todayISO()} value={form.adjustment_date} error={errors.adjustment_date} onChange={set('adjustment_date')} />
      </div>
      {form.direction === 'in' ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <TextInput label="Cost per unit" type="number" min="0" step="any" hint={product?.cost_price ? `Default ${money(product.cost_price)}` : undefined} value={form.unit_cost} onChange={set('unit_cost')} />
          <TextInput label="Batch no." value={form.batch_no} onChange={set('batch_no')} />
          <TextInput label="Expires on" type="date" required={product?.track_expiry} value={form.expiry_date} error={errors.expiry_date} onChange={set('expiry_date')} />
        </div>
      ) : (
        batches.length > 1 && (
          <SelectInput label="From batch" hint="Leave on automatic to take from the batch that expires first" value={form.batch_id} error={errors.batch_id} onChange={set('batch_id')}>
            <option value="">Automatic (first to expire)</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.batch_no || `Batch #${b.id}`} · {qty(b.quantity_remaining)} left{b.expiry_date ? ` · expires ${date(b.expiry_date)}` : ''}
              </option>
            ))}
          </SelectInput>
        )
      )}
      <TextArea label="Note" hint={form.reason === 'other' ? 'Required for "Other"' : undefined} value={form.note} error={errors.note} onChange={set('note')} />
    </Modal>
  )
}
