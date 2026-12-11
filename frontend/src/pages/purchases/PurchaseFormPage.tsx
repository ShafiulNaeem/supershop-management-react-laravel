import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, Trash2, Receipt } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ProductPicker } from '@/components/ProductPicker'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Feedback'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Field'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useLookups } from '@/lib/lookups'
import { todayISO, toDateInput, usePaymentMethods, useSuppliers } from '@/lib/options'
import type { Product, PurchaseDetail, Unit } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { Select } from '@/components/ui/Select'
import { toast } from '@/stores/toast'

interface Line {
  key: string
  product_id: number
  name: string
  base_unit_id: number
  base_unit: string
  track_expiry: boolean
  sale_price: string
  unit_id: number
  quantity: string
  unit_cost: string
  new_sale_price: string
  batch_no: string
  mfg_date: string
  expiry_date: string
}

/** Units the product can be bought in: its own unit, bigger units made of it, and same-base units (UNT-02). */
function unitChoices(units: Unit[], baseUnitId: number) {
  const base = units.find((u) => u.id === baseUnitId)
  return units
    .map((u) => {
      if (u.id === baseUnitId) return { unit: u, factor: 1 }
      if (u.base_unit_id === baseUnitId) return { unit: u, factor: Number(u.conversion_factor) }
      if (base?.base_unit_id === u.id) return { unit: u, factor: 1 / Number(base.conversion_factor) }
      if (base?.base_unit_id && u.base_unit_id === base.base_unit_id) return { unit: u, factor: Number(u.conversion_factor) / Number(base.conversion_factor) }
      return null
    })
    .filter((x): x is { unit: Unit; factor: number } => x !== null)
}

export function PurchaseFormPage() {
  const { id } = useParams()
  const existing = useQuery({
    queryKey: ['purchases', id],
    queryFn: async () => (await api.get<{ data: PurchaseDetail }>(`purchases/${id}`)).data.data,
    enabled: !!id,
  })
  if (id && !existing.data) return <p className="py-20 text-center text-sm text-slate-500">Loading…</p>
  return <PurchaseForm key={id ?? 'new'} existing={existing.data} />
}

function PurchaseForm({ existing }: { existing?: PurchaseDetail }) {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const can = useCan()
  const { money, qty } = useFormat()
  const suppliers = useSuppliers()
  const { units } = useLookups()
  const methods = usePaymentMethods()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [header, setHeader] = useState({
    supplier_id: existing ? String(existing.supplier_id) : (params.get('supplier_id') ?? ''),
    purchase_date: existing ? toDateInput(existing.purchase_date) : todayISO(),
    supplier_invoice_no: existing?.supplier_invoice_no ?? '',
    discount: existing && Number(existing.discount) ? String(Number(existing.discount)) : '',
    transport_cost: existing && Number(existing.transport_cost) ? String(Number(existing.transport_cost)) : '',
    other_cost: existing && Number(existing.other_cost) ? String(Number(existing.other_cost)) : '',
    paid: '',
    payment_method: methods[0]?.key ?? 'cash',
    transaction_ref: '',
    note: existing?.note ?? '',
  })
  const [lines, setLines] = useState<Line[]>(
    existing?.items.map((i) => ({
      key: `e${i.id}`,
      product_id: i.product.id,
      name: i.product.name,
      base_unit_id: i.unit_id, // replaced by real base when units load (factor shown from server)
      base_unit: i.base_unit ?? '',
      track_expiry: i.product.track_expiry,
      sale_price: '',
      unit_id: i.unit_id,
      quantity: String(Number(i.quantity)),
      unit_cost: String(Number(i.unit_cost)),
      new_sale_price: i.new_sale_price ? String(Number(i.new_sale_price)) : '',
      batch_no: i.batch_no ?? '',
      mfg_date: toDateInput(i.mfg_date),
      expiry_date: toDateInput(i.expiry_date),
    })) ?? [],
  )

  // For edits, the product's base unit is needed for conversions.
  const productUnits = useQuery({
    queryKey: ['purchase-form', 'product-units', existing?.id],
    queryFn: async () => {
      const map: Record<number, { unit_id: number; sale_price: string }> = {}
      for (const l of existing?.items ?? []) {
        const p = (await api.get<{ data: Product }>(`products/${l.product.id}`)).data.data
        map[p.id] = { unit_id: p.unit_id, sale_price: p.sale_price }
      }
      return map
    },
    enabled: !!existing,
  }).data

  const effectiveLines = useMemo(
    () => lines.map((l) => (productUnits?.[l.product_id] && l.key.startsWith('e') ? { ...l, base_unit_id: productUnits[l.product_id].unit_id, sale_price: productUnits[l.product_id].sale_price } : l)),
    [lines, productUnits],
  )

  const addProduct = (p: Product) => {
    const found = lines.find((l) => l.product_id === p.id && !l.batch_no && !l.expiry_date)
    if (found && !p.track_expiry) {
      setLines(lines.map((l) => (l === found ? { ...l, quantity: String(Number(l.quantity || 0) + 1) } : l)))
      return
    }
    setLines([
      ...lines,
      {
        key: `n${Date.now()}`,
        product_id: p.id,
        name: p.name,
        base_unit_id: p.unit_id,
        base_unit: p.unit?.short_name ?? '',
        track_expiry: p.track_expiry,
        sale_price: p.sale_price,
        unit_id: p.unit_id,
        quantity: '1',
        unit_cost: p.cost_price && Number(p.cost_price) ? String(Number(p.cost_price)) : '',
        new_sale_price: '',
        batch_no: '',
        mfg_date: '',
        expiry_date: '',
      },
    ])
  }
  const update = (key: string, patch: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  // Same maths as the server: discount and extra costs are spread over lines by value (landed cost).
  const totals = useMemo(() => {
    const subtotal = effectiveLines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unit_cost || 0), 0)
    const discount = Number(header.discount || 0)
    const extra = Number(header.transport_cost || 0) + Number(header.other_cost || 0) - discount
    const total = subtotal - discount + Number(header.transport_cost || 0) + Number(header.other_cost || 0)
    return { subtotal, total, extra }
  }, [effectiveLines, header])

  const save = useMutation({
    mutationFn: async () => {
      const body = {
        ...header,
        paid: existing ? undefined : header.paid || 0,
        discount: header.discount || 0,
        transport_cost: header.transport_cost || 0,
        other_cost: header.other_cost || 0,
        items: effectiveLines.map((l) => ({
          product_id: l.product_id,
          unit_id: l.unit_id,
          quantity: l.quantity,
          unit_cost: l.unit_cost || 0,
          new_sale_price: l.new_sale_price || null,
          batch_no: l.batch_no || null,
          mfg_date: l.mfg_date || null,
          expiry_date: l.expiry_date || null,
        })),
      }
      return existing
        ? (await api.put<{ message: string; data: PurchaseDetail }>(`purchases/${existing.id}`, body)).data
        : (await api.post<{ message: string; data: PurchaseDetail }>('purchases', body)).data
    },
    onMutate: () => setErrors({}),
    onSuccess: (res) => {
      toast.success(res.message)
      navigate(`/purchases/${res.data.id}`)
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })

  const lineError = (i: number) =>
    ['product_id', 'unit_id', 'quantity', 'unit_cost', 'expiry_date', 'mfg_date', 'new_sale_price'].map((f) => errors[`items.${i}.${f}`]).filter(Boolean)
  const set = (k: keyof typeof header) => (e: { target: { value: string } }) => setHeader({ ...header, [k]: e.target.value })
  const needsRef = methods.find((m) => m.key === header.payment_method)?.needs_reference

  return (
    <>
      <Link to={existing ? `/purchases/${existing.id}` : '/purchases'} className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Back
      </Link>
      <PageHeader
        title={existing ? `Edit ${existing.reference_no}` : 'New purchase'}
        description="Pick the supplier, scan or search products, enter quantity and buying price. Save adds the stock."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card className="grid gap-4 p-5 sm:grid-cols-3">
            <SelectInput label="Supplier" required value={header.supplier_id} error={errors.supplier_id} onChange={set('supplier_id')}>
              <option value="">Choose supplier…</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.company ? ` (${s.company})` : ''}
                </option>
              ))}
            </SelectInput>
            <TextInput label="Purchase date" type="date" required max={todayISO()} value={header.purchase_date} error={errors.purchase_date} onChange={set('purchase_date')} />
            <TextInput label="Supplier's bill no." placeholder="Optional" value={header.supplier_invoice_no} error={errors.supplier_invoice_no} onChange={set('supplier_invoice_no')} />
          </Card>

          <Card>
            <div className="border-b border-slate-100 p-4">
              <ProductPicker onPick={addProduct} activeOnly={false} autoFocus={!existing} />
              {errors.items && <p className="mt-2 text-sm text-red-600">{errors.items}</p>}
            </div>
            {effectiveLines.length === 0 ? (
              <p className="px-4 py-12 text-center text-sm text-slate-500">Scan a barcode or search to add the first product.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {effectiveLines.map((l, i) => {
                  const choices = units.length ? unitChoices(units, l.base_unit_id) : []
                  const factor = choices.find((c) => c.unit.id === l.unit_id)?.factor ?? 1
                  const lineTotal = Number(l.quantity || 0) * Number(l.unit_cost || 0)
                  const baseQty = Number(l.quantity || 0) * factor
                  const landed = totals.subtotal > 0 && baseQty > 0 ? (lineTotal + (totals.extra * lineTotal) / totals.subtotal) / baseQty : 0
                  const errs = lineError(i)
                  return (
                    <div key={l.key} className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-slate-900">{l.name}</p>
                          <p className="text-xs text-slate-500">
                            {factor !== 1 && `= ${qty(baseQty)} ${l.base_unit} · `}
                            Cost per {l.base_unit || 'unit'} after discount & transport: <b>{money(landed)}</b>
                            {l.sale_price && ` · selling now at ${money(l.sale_price)}`}
                          </p>
                        </div>
                        <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove line">
                          <Trash2 className="size-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                        <label className="text-xs text-slate-500">
                          Quantity
                          <input type="number" min="0" step="any" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
                        </label>
                        <label className="text-xs text-slate-500">
                          Bought in
                          <span className="mt-1 block"><Select value={l.unit_id} onChange={(e) => update(l.key, { unit_id: Number(e.target.value) })} aria-label="Bought in" className="text-slate-900">
                            {(choices.length ? choices : [{ unit: { id: l.unit_id, short_name: l.base_unit } as Unit, factor: 1 }]).map((c) => (
                              <option key={c.unit.id} value={c.unit.id}>
                                {c.unit.short_name}
                                {c.factor !== 1 ? ` (${c.factor} ${l.base_unit})` : ''}
                              </option>
                            ))}
                          </Select></span>
                        </label>
                        <label className="text-xs text-slate-500">
                          Price per {choices.find((c) => c.unit.id === l.unit_id)?.unit.short_name ?? 'unit'}
                          <input type="number" min="0" step="any" value={l.unit_cost} onChange={(e) => update(l.key, { unit_cost: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
                        </label>
                        {can('products.change_price') && (
                          <label className="text-xs text-slate-500">
                            New selling price
                            <input type="number" min="0" step="any" placeholder="Keep" value={l.new_sale_price} onChange={(e) => update(l.key, { new_sale_price: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-2 text-sm" />
                          </label>
                        )}
                        <div className="text-right text-xs text-slate-500">
                          Line total
                          <p className="mt-2 text-sm font-semibold text-slate-900">{money(lineTotal)}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-3 rounded-lg bg-slate-50 p-3">
                        <label className="text-xs text-slate-500">
                          Batch no.
                          <input value={l.batch_no} placeholder="Optional" onChange={(e) => update(l.key, { batch_no: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-card px-2.5 py-2 text-sm" />
                        </label>
                        <label className="text-xs text-slate-500">
                          Made on
                          <input type="date" value={l.mfg_date} onChange={(e) => update(l.key, { mfg_date: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-card px-2.5 py-2 text-sm" />
                        </label>
                        <label className="text-xs text-slate-500">
                          Expires on {l.track_expiry && <span className="text-red-500">*</span>}
                          <input type="date" value={l.expiry_date} onChange={(e) => update(l.key, { expiry_date: e.target.value })} className="mt-1 w-full rounded-lg border border-slate-300 bg-card px-2.5 py-2 text-sm" />
                        </label>
                      </div>
                      {errs.length > 0 && <p className="text-sm text-red-600">{errs.join(' ')}</p>}
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card className="space-y-4 p-5 xl:sticky xl:top-4">
            <h2 className="flex items-center gap-3 text-slate-950"><span className="flex size-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-500/30"><Receipt className="size-4.5" /></span>Bill</h2>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500">Goods ({effectiveLines.length} lines)</span>
              <span className="font-medium">{money(totals.subtotal)}</span>
            </div>
            <TextInput label="Discount from supplier" type="number" min="0" step="any" value={header.discount} error={errors.discount} onChange={set('discount')} />
            <div className="grid grid-cols-2 gap-3">
              <TextInput label="Transport" type="number" min="0" step="any" value={header.transport_cost} error={errors.transport_cost} onChange={set('transport_cost')} />
              <TextInput label="Other costs" type="number" min="0" step="any" value={header.other_cost} error={errors.other_cost} onChange={set('other_cost')} />
            </div>
            <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-semibold">
              <span>Total</span>
              <span>{money(totals.total)}</span>
            </div>
            {existing ? (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                Already paid {money(existing.paid)}. To pay more, use <b>Pay supplier</b>.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <TextInput label="Paid now" type="number" min="0" step="any" placeholder="0" value={header.paid} error={errors.paid} onChange={set('paid')} />
                  <SelectInput label="Paid by" value={header.payment_method} error={errors.payment_method} onChange={set('payment_method')}>
                    {methods.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </SelectInput>
                </div>
                {needsRef && Number(header.paid) > 0 && <TextInput label="Transaction ID" value={header.transaction_ref} onChange={set('transaction_ref')} />}
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setHeader({ ...header, paid: String(totals.total) })}>Paid in full</Button>
                  <Button size="sm" variant="ghost" onClick={() => setHeader({ ...header, paid: '' })}>Nothing paid</Button>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Due to supplier</span>
                  <span className={`font-semibold ${totals.total - Number(header.paid || 0) > 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(Math.max(0, totals.total - Number(header.paid || 0)))}</span>
                </div>
              </>
            )}
            <TextArea label="Note" value={header.note} onChange={set('note')} />
            <Button className="w-full" loading={save.isPending} disabled={effectiveLines.length === 0} onClick={() => save.mutate()}>
              {existing ? 'Save changes' : 'Save purchase & add stock'}
            </Button>
          </Card>
        </div>
      </div>
    </>
  )
}
