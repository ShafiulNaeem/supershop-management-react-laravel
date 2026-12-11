import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Ban, Printer, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Badge, Card, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { usePaymentMethods } from '@/lib/options'
import { printReceipt, printReturnReceipt } from '@/lib/printing'
import type { Invoice, ReturnReceipt } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { toast } from '@/stores/toast'
import { SALE_STATUS } from '@/lib/labels'

export function SaleDetailPage() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const can = useCan()
  const qc = useQueryClient()
  const { money, qty, date } = useFormat()
  const [returning, setReturning] = useState(params.get('return') === '1')
  const [voiding, setVoiding] = useState(false)

  const { data: s } = useQuery({
    queryKey: ['sales', id],
    queryFn: async () => (await api.get<{ data: Invoice }>(`sales/${id}`)).data.data,
  })
  const reprint = useMutation({
    mutationFn: async () => (await api.post<{ data: Invoice }>(`sales/${id}/reprint`)).data.data,
    onSuccess: async (inv) => {
      qc.setQueryData(['sales', id], inv)
      try {
        await printReceipt(inv, { reprint: true })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Printing failed.')
      }
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (!s) return <p className="py-20 text-center text-sm text-slate-500">Loading…</p>
  const returnable = s.status !== 'voided' && s.items.some((i) => Number(i.quantity) > Number(i.returned_quantity))
  const status = SALE_STATUS[s.status]

  return (
    <>
      <Link to="/sales" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> All sales
      </Link>
      <PageHeader
        title={`Bill ${s.invoice_no}`}
        description={`${date(s.sold_at, true)} · ${s.customer?.name ?? 'Walk-in customer'} · cashier ${s.cashier ?? '—'} · printed ${s.print_count}×`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            <Button variant="secondary" icon={<Printer className="size-4" />} loading={reprint.isPending} onClick={() => reprint.mutate()}>Print again</Button>
            {can('sales.return') && returnable && (
              <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => setReturning(true)}>Take return</Button>
            )}
            {can('sales.void') && s.status === 'completed' && (
              <Button variant="ghost" className="text-red-600 hover:bg-red-50" icon={<Ban className="size-4" />} onClick={() => setVoiding(true)}>Cancel bill</Button>
            )}
          </div>
        }
      />
      {s.status === 'voided' && (
        <p className="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          Cancelled by {s.voided_by ?? '—'} on {date(s.voided_at, true)}. Reason: {s.void_reason}. The stock went back and the bill does not count in sales.
        </p>
      )}
      <StatGrid>
        <StatCard label="Bill total" value={money(s.total)} hint={`Subtotal ${money(s.subtotal)} − discount ${money(Number(s.item_discount) + Number(s.bill_discount) + Number(s.promo_discount))} + VAT ${money(s.vat_total)}`} />
        <StatCard label="Paid" value={money(s.paid)} tone="green" hint={Number(s.change) > 0 ? `Change given ${money(s.change)}` : undefined} />
        <StatCard label="Returned" value={money(s.returned_total)} tone="amber" />
        <StatCard label="Due" value={<span className={Number(s.due) > 0 ? 'text-red-600' : ''}>{money(s.due)}</span>} tone="red" />
      </StatGrid>

      <Card className="mt-6 overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3 text-right">Qty</th>
              <th className="px-4 py-3 text-right">Price</th>
              <th className="px-4 py-3 text-right">Discount</th>
              <th className="px-4 py-3 text-right">VAT</th>
              <th className="px-4 py-3 text-right">Amount</th>
              {s.cost_total !== null && <th className="px-4 py-3 text-right">Profit</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {s.items.map((i) => (
              <tr key={i.id}>
                <td className="px-4 py-3 font-medium text-slate-900">{i.name}</td>
                <td className="px-4 py-3 text-right">
                  {qty(i.quantity)}
                  {Number(i.returned_quantity) > 0 && <p className="text-xs text-brand-700">{qty(i.returned_quantity)} returned</p>}
                </td>
                <td className="px-4 py-3 text-right">{money(i.unit_price)}</td>
                <td className="px-4 py-3 text-right">{Number(i.discount) > 0 ? money(i.discount) : '—'}</td>
                <td className="px-4 py-3 text-right">{Number(i.vat_amount) > 0 ? money(i.vat_amount) : '—'}</td>
                <td className="px-4 py-3 text-right font-medium">{money(i.line_total)}</td>
                {i.cost_total !== null && <td className="px-4 py-3 text-right text-slate-600">{money(Number(i.paid_value) - Number(i.vat_amount) - Number(i.cost_total))}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Payments</h2>
          {s.payments.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing paid at the counter (sold on due).</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {s.payments.map((p, k) => (
                <li key={k} className="flex justify-between py-2">
                  <span>{p.label}{p.transaction_ref && <span className="text-slate-500"> ({p.transaction_ref})</span>}</span>
                  <span className="font-medium">{money(p.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          {s.promo_code && <p className="mt-3 text-sm text-brand-700">Promo {s.promo_code} saved {money(s.promo_discount)}.</p>}
          {s.note && <p className="mt-3 text-sm text-slate-600">Note: {s.note}</p>}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold text-slate-900">Returns</h2>
          {s.returns.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing returned from this bill.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {s.returns.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                  <div>
                    <p className="font-mono">{r.reference_no} · {date(r.returned_at, true)}</p>
                    <p className="text-xs text-slate-500">
                      {Number(r.refund_amount) > 0 && `Refunded ${money(r.refund_amount)}`}
                      {Number(r.due_reduced) > 0 && ` · due reduced ${money(r.due_reduced)}`}
                      {r.reason && ` · ${r.reason}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{money(r.total)}</span>
                    <button
                      type="button"
                      title="Print return slip"
                      aria-label="Print return slip"
                      className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      onClick={async () => printReturnReceipt((await api.get<{ data: ReturnReceipt }>(`sale-returns/${r.id}`)).data.data)}
                    >
                      <Printer className="size-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {returning && <SaleReturnModal sale={s} onClose={() => setReturning(false)} />}
      {voiding && <VoidModal sale={s} onClose={() => setVoiding(false)} />}
    </>
  )
}

/** SAL-05: give back some or all items. Money first clears what the customer owes on this bill. */
export function SaleReturnModal({ sale, onClose }: { sale: Invoice; onClose: () => void }) {
  const qc = useQueryClient()
  const methods = usePaymentMethods()
  const { money, qty } = useFormat()
  const [lines, setLines] = useState<Record<number, string>>({})
  const [refundMethod, setRefundMethod] = useState('cash')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})

  const value = sale.items.reduce((sum, i) => {
    const q = Number(lines[i.id] || 0)
    return sum + (Number(i.quantity) > 0 ? (Number(i.paid_value) / Number(i.quantity)) * q : 0)
  }, 0)
  const dueCleared = Math.min(value, Number(sale.due))
  const refund = Math.max(0, value - dueCleared)

  const save = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ message: string; data: ReturnReceipt }>(`sales/${sale.id}/returns`, {
          items: Object.entries(lines).filter(([, q]) => Number(q) > 0).map(([sale_item_id, quantity]) => ({ sale_item_id: Number(sale_item_id), quantity })),
          refund_method: refund > 0 ? refundMethod : null,
          reason: reason || null,
        })
      ).data,
    onSuccess: async (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['sales'] })
      qc.invalidateQueries({ queryKey: ['sale-returns'] })
      qc.invalidateQueries({ queryKey: ['shift'] })
      onClose()
      try {
        await printReturnReceipt(res.data)
      } catch {
        toast.error('Return saved, but the slip did not print.')
      }
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })

  return (
    <Modal
      open
      size="lg"
      title={`Return from ${sale.invoice_no}`}
      description="Write how many of each item came back. Returned goods go back into stock."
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
        {sale.items.map((i) => {
          const left = Number(i.quantity) - Number(i.returned_quantity)
          return (
            <div key={i.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-slate-900">{i.name}</p>
                <p className="text-xs text-slate-500">
                  Bought {qty(i.quantity)} · paid {money(Number(i.paid_value) / Number(i.quantity))} each
                  {Number(i.returned_quantity) > 0 && ` · ${qty(i.returned_quantity)} already returned`}
                </p>
              </div>
              {left > 0 ? (
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    max={left}
                    step="any"
                    value={lines[i.id] ?? ''}
                    placeholder="0"
                    aria-label={`Quantity of ${i.name} returned`}
                    onChange={(e) => setLines({ ...lines, [i.id]: e.target.value })}
                    className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-right"
                  />
                  <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setLines({ ...lines, [i.id]: String(left) })}>All {qty(left)}</button>
                </div>
              ) : (
                <Badge tone="grey">All returned</Badge>
              )}
            </div>
          )
        })}
      </div>
      {errors.items && <p className="text-sm text-red-600">{errors.items}</p>}
      <div className="rounded-xl bg-slate-50 p-4 text-sm">
        <div className="flex justify-between"><span>Value of returned goods</span><span className="font-semibold">{money(value)}</span></div>
        {dueCleared > 0 && <div className="flex justify-between text-brand-800"><span>Clears the customer's due on this bill</span><span>−{money(dueCleared)}</span></div>}
        <div className="mt-1 flex justify-between text-base font-semibold"><span>Give back to customer</span><span>{money(refund)}</span></div>
      </div>
      {refund > 0 && (
        <SelectInput label="Give the money back by" value={refundMethod} onChange={(e) => setRefundMethod(e.target.value)} error={errors.refund_method}>
          {methods.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
        </SelectInput>
      )}
      <TextInput label="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. damaged, wrong size, changed mind" error={errors.reason} />
    </Modal>
  )
}

function VoidModal({ sale, onClose }: { sale: Invoice; onClose: () => void }) {
  const qc = useQueryClient()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: async () => (await api.post<{ message: string; data: Invoice }>(`sales/${sale.id}/void`, { reason })).data,
    onSuccess: (res) => {
      toast.success(res.message)
      qc.setQueryData(['sales', String(sale.id)], res.data)
      qc.invalidateQueries({ queryKey: ['sales'] })
      qc.invalidateQueries({ queryKey: ['shift'] })
      onClose()
    },
    onError: (e) => {
      setError(fieldErrors(e).reason ?? '')
      toast.error(errorMessage(e))
    },
  })
  return (
    <Modal
      open
      title={`Cancel bill ${sale.invoice_no}?`}
      description="All items go back into stock and the money no longer counts as a sale. This is written in the activity log."
      onClose={onClose}
      onSubmit={() => save.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Keep the bill</Button>
          <Button type="submit" variant="danger" loading={save.isPending}>Cancel bill</Button>
        </>
      }
    >
      <TextArea label="Why is it being cancelled?" required value={reason} onChange={(e) => setReason(e.target.value)} error={error} rows={3} />
    </Modal>
  )
}
