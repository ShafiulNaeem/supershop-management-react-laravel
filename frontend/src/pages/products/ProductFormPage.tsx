import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Banknote, Boxes, Image as ImageIcon, ImagePlus, Layers, Loader2, Package, Plus, TrendingDown, TrendingUp, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Badge, Card, PageHeader } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextArea, TextInput } from '@/components/ui/Field'
import { api } from '@/lib/api'
import { useCrud } from '@/lib/crud'
import { useFormat } from '@/lib/format'
import { useLookups } from '@/lib/lookups'
import type { Product } from '@/lib/types'
import { useAuth, useCan } from '@/stores/auth'

const empty = {
  name: '',
  barcode: '',
  sku: '',
  brand: '',
  description: '',
  category_id: '',
  subcategory_id: '',
  unit_id: '',
  cost_price: '',
  sale_price: '',
  vat_percent: '',
  reorder_level: '',
  track_expiry: false,
  is_active: true,
}

function Section({ title, description, icon, children }: { title: string; description: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Card className="grid gap-6 p-6 lg:grid-cols-3">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-500/30 [&_svg]:size-5">{icon}</span>
        <div>
          <h2 className="text-slate-950">{title}</h2>
          <p className="mt-1 text-sm text-slate-500">{description}</p>
        </div>
      </div>
      <div className="space-y-4 lg:col-span-2">{children}</div>
    </Card>
  )
}

function initialForm(product: Product | undefined, defaultVat: number) {
  if (!product) return { ...empty, vat_percent: String(defaultVat) }
  return {
    name: product.name,
    barcode: product.barcode,
    sku: product.sku,
    brand: product.brand ?? '',
    description: product.description ?? '',
    category_id: String(product.category_id),
    subcategory_id: product.subcategory_id ? String(product.subcategory_id) : '',
    unit_id: String(product.unit_id),
    cost_price: product.cost_price ?? '',
    sale_price: product.sale_price,
    vat_percent: product.vat_percent,
    reorder_level: String(Number(product.reorder_level)),
    track_expiry: product.track_expiry,
    is_active: product.is_active,
  }
}

/** Loads the product when editing, then mounts the form with it, so the form starts from real values. */
export function ProductFormPage() {
  const { id } = useParams()
  const editingId = id ? Number(id) : undefined

  const { data: product, isLoading } = useQuery({
    queryKey: ['products', 'one', editingId],
    queryFn: async () => (await api.get<{ data: Product }>(`products/${editingId}`)).data.data,
    enabled: !!editingId,
  })

  if (editingId && isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-24 text-slate-500">
        <Loader2 className="size-5 animate-spin" /> Loading product…
      </div>
    )
  }

  return <ProductForm key={product?.id ?? 'new'} product={product} editingId={editingId} />
}

function ProductForm({ product, editingId }: { product?: Product; editingId?: number }) {
  const navigate = useNavigate()
  const can = useCan()
  const fmt = useFormat()
  const defaultVat = useAuth((s) => s.settings?.stock.default_vat_percent ?? 0)
  const { categories, subcategories, units } = useLookups()
  const { save, errors } = useCrud('products')
  const [form, setForm] = useState(() => initialForm(product, defaultVat))
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(product?.image_url ?? null)
  const [extra, setExtra] = useState(() => (product?.extra_barcodes ?? []).map((b) => ({ barcode: b.barcode, label: b.label ?? '', quantity: String(Number(b.quantity)) })))
  const setExtraRow = (i: number, patch: Partial<(typeof extra)[number]>) => setExtra((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)))

  const seeCost = can('products.view_cost')
  const canChangePrice = !editingId || can('products.change_price')

  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const subOptions = subcategories.filter((s) => String(s.category_id) === form.category_id)

  const cost = Number(form.cost_price || 0)
  const sale = Number(form.sale_price || 0)
  const margin = sale - cost
  const marginPct = sale > 0 ? (margin / sale) * 100 : 0

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const body = new FormData()
    for (const [k, v] of Object.entries(form)) {
      if (k === 'cost_price' && !seeCost) continue
      body.append(k, typeof v === 'boolean' ? (v ? '1' : '0') : v)
    }
    if (image) body.append('image', image)
    body.append('extra_barcodes', JSON.stringify(extra.filter((r) => r.barcode.trim()).map((r) => ({ barcode: r.barcode.trim(), label: r.label || null, quantity: r.quantity || '1' }))))
    save.mutate({ id: editingId, body }, { onSuccess: () => navigate('/products') })
  }

  return (
    <form onSubmit={submit} noValidate>
      <Link to="/products" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Back to products
      </Link>
      <PageHeader
        title={editingId ? `Edit ${product?.name ?? 'product'}` : 'Add a product'}
        description="Fields with * are required. Everything else can be filled in later."
      />

      <div className="space-y-6">
        <Section icon={<Package />} title="What is it?" description="The name and codes staff and scanners use to find it.">
          <TextInput label="Product name" required autoFocus placeholder="Miniket Rice 5 kg" value={form.name} error={errors.name} onChange={(e) => set({ name: e.target.value })} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput
              label="Barcode"
              placeholder="Scan or type it"
              hint="Leave empty and the system will make one you can print."
              value={form.barcode}
              error={errors.barcode}
              onChange={(e) => set({ barcode: e.target.value.trim() })}
            />
            <TextInput label="SKU (your own code)" placeholder="Made automatically if empty" value={form.sku} error={errors.sku} onChange={(e) => set({ sku: e.target.value })} />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-700">More barcodes (optional)</p>
            <p className="mb-2 text-xs text-slate-500">For a pack or carton with its own barcode, or a second code on the same item. Scanning it adds that many items to the bill.</p>
            {extra.map((r, i) => (
              <div key={i} className="mb-2 flex flex-wrap items-start gap-2">
                <input value={r.barcode} aria-label="Extra barcode" placeholder="Barcode" onChange={(e) => setExtraRow(i, { barcode: e.target.value.trim() })} className="w-44 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
                <input value={r.label} aria-label="What it is" placeholder="e.g. Pack of 12" onChange={(e) => setExtraRow(i, { label: e.target.value })} className="w-36 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
                <label className="flex items-center gap-1 text-sm text-slate-600">
                  counts as
                  <input type="number" min="0" step="any" value={r.quantity} aria-label="Quantity per scan" onChange={(e) => setExtraRow(i, { quantity: e.target.value })} className="w-20 rounded-lg border border-slate-300 px-2 py-2 text-sm" />
                </label>
                <button type="button" aria-label="Remove barcode" onClick={() => setExtra((rows) => rows.filter((_, j) => j !== i))} className="rounded-md p-2 text-slate-400 hover:text-red-600"><X className="size-4" /></button>
                {Object.entries(errors).filter(([k]) => k.startsWith(`extra_barcodes.${i}.`)).map(([k, m]) => <p key={k} className="w-full text-xs text-red-600">{m}</p>)}
              </div>
            ))}
            {extra.length < 10 && (
              <Button size="sm" variant="ghost" icon={<Plus className="size-4" />} onClick={() => setExtra((rows) => [...rows, { barcode: '', label: '', quantity: '1' }])}>Add a barcode</Button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput label="Category" required value={form.category_id} error={errors.category_id} onChange={(e) => set({ category_id: e.target.value, subcategory_id: '' })}>
              <option value="">Choose a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectInput>
            <SelectInput
              label="Subcategory"
              hint={form.category_id && subOptions.length === 0 ? 'This category has no subcategories. That is fine.' : 'Optional'}
              disabled={subOptions.length === 0}
              value={form.subcategory_id}
              error={errors.subcategory_id}
              onChange={(e) => set({ subcategory_id: e.target.value })}
            >
              <option value="">None</option>
              {subOptions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </SelectInput>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Brand" placeholder="Optional" value={form.brand} error={errors.brand} onChange={(e) => set({ brand: e.target.value })} />
            <SelectInput label="Sold by" required value={form.unit_id} error={errors.unit_id} onChange={(e) => set({ unit_id: e.target.value })}>
              <option value="">Choose a unit</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.short_name})
                </option>
              ))}
            </SelectInput>
          </div>
        </Section>

        <Section icon={<Banknote />} title="Price" description="What you pay for it and what customers pay. The margin is worked out for you.">
          <div className="grid gap-4 sm:grid-cols-3">
            {seeCost && (
              <TextInput
                label="Buying price"
                type="number"
                min="0"
                step="any"
                inputMode="decimal"
                placeholder="0.00"
                hint="Updates by itself after each purchase"
                value={form.cost_price}
                error={errors.cost_price}
                onChange={(e) => set({ cost_price: e.target.value })}
              />
            )}
            <TextInput
              label="Selling price"
              required
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              placeholder="0.00"
              disabled={!canChangePrice}
              hint={canChangePrice ? undefined : 'You are not allowed to change this'}
              value={form.sale_price}
              error={errors.sale_price}
              onChange={(e) => set({ sale_price: e.target.value })}
            />
            <TextInput label="VAT %" type="number" min="0" max="100" step="any" value={form.vat_percent} error={errors.vat_percent} onChange={(e) => set({ vat_percent: e.target.value })} />
          </div>
          {seeCost && sale > 0 && (
            <div className={`flex items-center gap-3 rounded-xl p-4 ${margin < 0 ? 'bg-red-50 text-red-800' : 'bg-brand-50 text-brand-800'}`}>
              {margin < 0 ? <TrendingDown className="size-5" /> : <TrendingUp className="size-5" />}
              <p className="text-sm">
                {margin < 0 ? (
                  <>
                    You <b>lose {fmt.money(-margin)}</b> on each one sold. The selling price is below the buying price.
                  </>
                ) : (
                  <>
                    You earn <b>{fmt.money(margin)}</b> on each one sold ({marginPct.toFixed(1)}% of the selling price).
                  </>
                )}
              </p>
            </div>
          )}
          {editingId && seeCost && product?.price_history && product.price_history.length > 0 && (
            <details className="rounded-xl bg-slate-50 p-4 text-sm">
              <summary className="cursor-pointer font-medium text-slate-700">Price history ({product.price_history.length})</summary>
              <ul className="mt-3 space-y-2">
                {product.price_history.map((h, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2 text-slate-600">
                    <span>
                      Selling {fmt.money(h.old_sale_price)} → <b>{fmt.money(h.new_sale_price)}</b>, buying {fmt.money(h.old_cost_price)} → <b>{fmt.money(h.new_cost_price)}</b>
                    </span>
                    <span className="text-slate-400">
                      {h.changed_by ?? 'System'}, {fmt.date(h.created_at, true)}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Section>

        <Section icon={<Boxes />} title="Stock" description="When to warn you, and whether to watch expiry dates.">
          <TextInput
            label="Warn me when stock falls to"
            type="number"
            min="0"
            step="any"
            placeholder="0"
            hint="The product shows as 'Low' on the dashboard at or below this number."
            value={form.reorder_level}
            error={errors.reorder_level}
            onChange={(e) => set({ reorder_level: e.target.value })}
          />
          <Switch
            label="Track expiry dates"
            description="For food, medicine and anything that goes off. You enter the expiry date when buying, and the oldest stock is sold first."
            checked={form.track_expiry}
            onChange={(v) => set({ track_expiry: v })}
          />
          <Switch label="Active" description="Turned-off products cannot be sold or bought." checked={form.is_active} onChange={(v) => set({ is_active: v })} />
        </Section>

        {editingId && product?.batches && product.batches.length > 0 && (
          <Section icon={<Layers />} title="Batches in stock" description="Each purchase is a batch. The batch that expires first is sold first.">
            <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Batch</th>
                    <th className="px-3 py-2">Expiry</th>
                    <th className="px-3 py-2 text-right">Left</th>
                    {seeCost && <th className="px-3 py-2 text-right">Cost / unit</th>}
                    <th className="px-3 py-2">From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {product.batches.map((b) => (
                    <tr key={b.id}>
                      <td className="px-3 py-2">{b.batch_no || '—'}<p className="text-xs text-slate-400">{fmt.date(b.created_at)}</p></td>
                      <td className="px-3 py-2">{b.expiry_date ? fmt.date(b.expiry_date) : 'No expiry'} {b.is_expired && <Badge tone="red">Expired</Badge>}</td>
                      <td className={`px-3 py-2 text-right ${Number(b.quantity_remaining) < 0 ? 'text-red-600' : ''}`}>{fmt.qty(b.quantity_remaining)}</td>
                      {seeCost && <td className="px-3 py-2 text-right">{fmt.money(b.unit_cost)}</td>}
                      <td className="px-3 py-2 capitalize text-slate-500">{b.source.replace(/_/g, ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        )}

        <Section icon={<ImageIcon />} title="Description & picture" description="Optional details for staff and invoices.">
          <TextArea label="Description" placeholder="Size, flavour, storage notes…" value={form.description} error={errors.description} onChange={(e) => set({ description: e.target.value })} />
          <div className="flex items-center gap-4">
            {preview ? (
              <img src={preview} alt="" className="size-20 rounded-xl object-cover ring-1 ring-slate-200" />
            ) : (
              <div className="flex size-20 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                <ImagePlus className="size-6" />
              </div>
            )}
            <div>
              <label className="relative inline-flex cursor-pointer items-center rounded-lg bg-card px-4 py-2 text-sm font-medium text-slate-700 shadow-sm ring-1 ring-slate-300 hover:bg-slate-50">
                {preview ? 'Change picture' : 'Upload picture'}
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null
                    setImage(file)
                    if (file) setPreview(URL.createObjectURL(file))
                  }}
                />
              </label>
              <p className="mt-1 text-xs text-slate-500">JPG or PNG, up to 2 MB.</p>
              {errors.image && <p className="mt-1 text-sm text-red-600">{errors.image}</p>}
            </div>
          </div>
        </Section>
      </div>

      <div className="sticky bottom-0 mt-6 -mx-4 flex justify-end gap-3 border-t border-slate-200 bg-card/90 px-4 py-4 backdrop-blur lg:-mx-8 lg:px-8">
        <Button variant="secondary" onClick={() => navigate('/products')}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {editingId ? 'Save changes' : 'Add product'}
        </Button>
      </div>
    </form>
  )
}
