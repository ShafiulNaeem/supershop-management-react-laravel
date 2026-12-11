import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Lock, HandCoins, Pencil, Printer, Trash2, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PaymentModal } from '@/components/PaymentModal'
import { Button } from '@/components/ui/Button'
import { Badge, Card, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { TextArea, TextInput } from '@/components/ui/Field'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api, errorMessage } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { methodLabel, todayISO, usePaymentMethods } from '@/lib/options'
import type { PurchaseDetail } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { toast } from '@/stores/toast'

export function PurchaseDetailPage() {
  const { id } = useParams()
  const can = useCan()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const methods = usePaymentMethods()
  const { money, qty, date } = useFormat()
  const [paying, setPaying] = useState(false)
  const [returning, setReturning] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const { data: p } = useQuery({
    queryKey: ['purchases', id],
    queryFn: async () => (await api.get<{ data: PurchaseDetail }>(`purchases/${id}`)).data.data,
  })
  const remove = useMutation({
    mutationFn: async () => (await api.delete<{ message: string }>(`purchases/${id}`)).data,
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['purchases'] })
      navigate('/purchases')
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  if (!p) return <p className="py-20 text-center text-sm text-slate-500">Loading…</p>

  return (
    <>
      <Link to="/purchases" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800 print:hidden">
        <ArrowLeft className="size-4" /> All purchases
      </Link>
      <PageHeader
        title={`Purchase ${p.reference_no}`}
        description={`${date(p.purchase_date)} · ${p.supplier?.name}${p.supplier_invoice_no ? ` · their bill ${p.supplier_invoice_no}` : ''} · entered by ${p.creator?.name ?? '—'}`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button variant="secondary" icon={<Printer className="size-4" />} onClick={() => window.print()}>Print</Button>
            {can('purchases.return') && (
              <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => setReturning(true)}>Return goods</Button>
            )}
            {can('suppliers.pay') && Number(p.due) > 0 && (
              <Button icon={<HandCoins className="size-4" />} onClick={() => setPaying(true)}>Pay {money(p.due)}</Button>
            )}
            {can('purchases.edit') && p.editable && (
              <Link to={`/purchases/${p.id}/edit`}>
                <Button variant="secondary" icon={<Pencil className="size-4" />}>Edit</Button>
              </Link>
            )}
            {can('purchases.delete') && p.editable && (
              <Button variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Trash2 className="size-4" />} onClick={() => setDeleting(true)}>Delete</Button>
            )}
          </div>
        }
      />
      {!p.editable && p.not_editable_reason && can('purchases.edit') && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200 print:hidden"><Lock className="size-4 shrink-0" /> Edit and delete are locked: {p.not_editable_reason}</p>
      )}
      <StatGrid>
        <StatCard label="Total" value={money(p.total)} hint={`Goods ${money(p.subtotal)} − discount ${money(p.discount)} + costs ${money(Number(p.transport_cost) + Number(p.other_cost))}`} />
        <StatCard label="Paid" value={money(p.paid)} tone="green" />
        <StatCard label="Returned" value={money(p.returned_total)} tone="amber" />
        <StatCard label="Due" value={<span className={Number(p.due) > 0 ? 'text-red-600' : ''}>{money(p.due)}</span>} tone="red" />
      </StatGrid>

      <Card className="mt-6 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
              <th className="px-4 py-3">Product</th>
              <th className="px-4 py-3">Batch / expiry</th>
              <th className="px-4 py-3 text-right">Quantity</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3 text-right">Line total</th>
              {can('products.view_cost') && <th className="px-4 py-3 text-right">Real cost / unit</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {p.items.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{i.product.name}</p>
                  <p className="text-xs text-slate-500">{i.product.sku}{i.new_sale_price && ` · new selling price ${money(i.new_sale_price)}`}</p>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {i.batch_no || '—'}
                  {i.expiry_date && <p className="text-xs">Expires {date(i.expiry_date)}</p>}
                </td>
                <td className="px-4 py-3 text-right">
                  {qty(i.quantity)} {i.unit?.short_name}
                  {Number(i.conversion_factor) !== 1 && <p className="text-xs text-slate-500">= {qty(i.base_quantity)} {i.base_unit}</p>}
                  {Number(i.returned_quantity) > 0 && <p className="text-xs text-brand-700">{qty(i.returned_quantity)} returned</p>}
                </td>
                <td className="px-4 py-3 text-right">{money(i.unit_cost)}</td>
                <td className="px-4 py-3 text-right font-medium">{money(i.line_total)}</td>
                {can('products.view_cost') && <td className="px-4 py-3 text-right text-slate-600">{money(i.landed_cost)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Payments</h2>
          {p.payments.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing paid yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {p.payments.map((pay) => (
                <li key={pay.id} className="flex justify-between py-2">
                  <span>
                    {date(pay.payment_date)} · {methodLabel(methods, pay.method)}
                    {pay.transaction_ref && <span className="text-slate-500"> ({pay.transaction_ref})</span>}
                  </span>
                  <span className="font-medium">{money(pay.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Returns to supplier</h2>
          {p.returns.length === 0 ? (
            <p className="text-sm text-slate-500">No goods returned.</p>
          ) : (
            p.returns.map((r) => (
              <div key={r.id} className="border-b border-slate-100 py-2 text-sm last:border-0">
                <div className="flex justify-between">
                  <span className="font-mono">{r.reference_no} · {date(r.return_date)}</span>
                  <span className="font-medium">{money(r.total)}</span>
                </div>
                <p className="text-xs text-slate-500">
                  {r.items.map((it) => `${it.product.name} × ${qty(it.quantity)}`).join(', ')}
                  {Number(r.cash_received) > 0 && ` · ${money(r.cash_received)} received in cash`}
                </p>
              </div>
            ))
          )}
        </Card>
      </div>
      {p.note && <p className="mt-4 text-sm text-slate-600">Note: {p.note}</p>}

      {paying && (
        <PaymentModal
          open
          onClose={() => setPaying(false)}
          endpoint={`suppliers/${p.supplier_id}/payments`}
          extra={{ purchase_id: p.id }}
          title={`Pay for ${p.reference_no}`}
          description={`Paying ${p.supplier?.name}. This purchase is cleared first.`}
          owed={p.due}
          submitLabel="Save payment"
          refresh={['purchases', 'suppliers', 'supplier']}
        />
      )}
      {returning && <ReturnModal purchase={p} onClose={() => setReturning(false)} />}
      <ConfirmDialog
        open={deleting}
        title={`Delete ${p.reference_no}?`}
        message={`Its goods come out of stock, and ${money(p.total)} comes off what you owe ${p.supplier?.name ?? 'the supplier'}. Money paid together with this purchase is cancelled too; a payment made later stays as an advance with the supplier. This cannot be undone.`}
        confirmLabel="Yes, delete it"
        loading={remove.isPending}
        onClose={() => setDeleting(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  )
}

function ReturnModal({ purchase, onClose }: { purchase: PurchaseDetail; onClose: () => void }) {
  const qc = useQueryClient()
  const { money, qty } = useFormat()
  const [amounts, setAmounts] = useState<Record<number, string>>({})
  const [form, setForm] = useState({ return_date: todayISO(), note: '' })
  const value = purchase.items.reduce((s, i) => s + Number(amounts[i.id] || 0) * Number(i.landed_cost ?? Number(i.unit_cost) / Number(i.conversion_factor)), 0)

  const save = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ message: string }>(`purchases/${purchase.id}/returns`, {
          ...form,
          items: Object.entries(amounts)
            .filter(([, v]) => Number(v) > 0)
            .map(([id, quantity]) => ({ purchase_item_id: Number(id), quantity })),
        })
      ).data,
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['purchases'] })
      qc.invalidateQueries({ queryKey: ['suppliers'] })
      onClose()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Modal
      open
      size="lg"
      title="Return goods to the supplier"
      description="Stock goes down. The value first reduces what you owe on this purchase; any extra the supplier pays back in cash."
      onClose={onClose}
      onSubmit={() => save.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={save.isPending} disabled={value <= 0}>Save return</Button>
        </>
      }
    >
      <div className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
        {purchase.items.map((i) => (
          <div key={i.id} className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="text-sm">
              <p className="font-medium text-slate-900">{i.product.name}</p>
              <p className="text-xs text-slate-500">
                Can return up to {qty(i.returnable_quantity)} {i.base_unit}
                {i.batch_no && ` · batch ${i.batch_no}`}
              </p>
            </div>
            <input
              type="number"
              min="0"
              max={Number(i.returnable_quantity)}
              step="any"
              disabled={Number(i.returnable_quantity) <= 0}
              placeholder="0"
              aria-label={`Return quantity for ${i.product.name}`}
              value={amounts[i.id] ?? ''}
              onChange={(e) => setAmounts({ ...amounts, [i.id]: e.target.value })}
              className="w-28 rounded-lg border border-slate-300 px-2.5 py-2 text-right text-sm"
            />
          </div>
        ))}
      </div>
      <TextInput label="Return date" type="date" max={todayISO()} value={form.return_date} onChange={(e) => setForm({ ...form, return_date: e.target.value })} />
      <TextArea label="Reason" placeholder="Damaged, wrong item…" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      <p className="text-sm text-slate-600">
        Return value: <b>{money(value)}</b>
        {value > Number(purchase.due) && Number(purchase.due) >= 0 && (
          <Badge tone="amber">{money(value - Number(purchase.due))} to collect in cash</Badge>
        )}
      </p>
    </Modal>
  )
}
