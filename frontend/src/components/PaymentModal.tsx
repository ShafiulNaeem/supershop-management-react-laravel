import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { todayISO, usePaymentMethods } from '@/lib/options'
import { toast } from '@/stores/toast'
import { Button } from './ui/Button'
import { SelectInput, TextArea, TextInput } from './ui/Field'
import { Modal } from './ui/Modal'

/** Pay a supplier (PAY-06) or take money a customer owes (PAY-05). */
export function PaymentModal({
  open,
  onClose,
  endpoint,
  title,
  description,
  owed,
  submitLabel,
  refresh,
  extra,
}: {
  open: boolean
  onClose: () => void
  endpoint: string
  title: string
  description: string
  owed: string
  submitLabel: string
  refresh: string[]
  extra?: Record<string, unknown>
}) {
  const methods = usePaymentMethods()
  const { money } = useFormat()
  const qc = useQueryClient()
  const [form, setForm] = useState({ amount: '', payment_date: todayISO(), method: methods[0]?.key ?? 'cash', transaction_ref: '', note: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const needsRef = methods.find((m) => m.key === form.method)?.needs_reference

  const save = useMutation({
    mutationFn: async () => (await api.post<{ message: string }>(endpoint, { ...form, ...extra })).data,
    onSuccess: (res) => {
      toast.success(res.message)
      refresh.forEach((key) => qc.invalidateQueries({ queryKey: [key] }))
      setForm({ ...form, amount: '', transaction_ref: '', note: '' })
      onClose()
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })

  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      onSubmit={() => save.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={save.isPending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className="rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-600">
        Currently owed: <b className="text-slate-900">{money(owed)}</b>
        {Number(owed) > 0 && (
          <button type="button" className="ml-2 font-medium text-brand-700 hover:underline" onClick={() => setForm({ ...form, amount: String(Number(owed)) })}>
            Pay all
          </button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Amount" type="number" min="0" step="any" required autoFocus value={form.amount} error={errors.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        <TextInput label="Date" type="date" required max={todayISO()} value={form.payment_date} error={errors.payment_date} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} />
        <SelectInput label="Paid by" required value={form.method} error={errors.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
          {methods.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </SelectInput>
        <TextInput
          label="Transaction ID"
          hint={needsRef ? 'From the card slip or mobile message' : 'Optional'}
          value={form.transaction_ref}
          error={errors.transaction_ref}
          onChange={(e) => setForm({ ...form, transaction_ref: e.target.value })}
        />
      </div>
      <TextArea label="Note" value={form.note} error={errors.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
      {form.amount && Number(form.amount) > 0 && (
        <p className="text-sm text-slate-600">
          After this, the amount owed will be <b>{money(Number(owed) - Number(form.amount))}</b>.
        </p>
      )}
    </Modal>
  )
}

/** A statement table with a running balance (SUP-02, RPT-07, RPT-10). */
export function LedgerTable({
  rows,
  debitLabel,
  creditLabel,
  balanceLabel,
}: {
  rows: { date: string | null; type: string; reference: string; description: string; debit: string; credit: string; balance: string }[]
  debitLabel: string
  creditLabel: string
  balanceLabel: string
}) {
  const { money, date } = useFormat()
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
            <th className="px-4 py-3">Date</th>
            <th className="px-4 py-3">What</th>
            <th className="px-4 py-3">Reference</th>
            <th className="px-4 py-3 text-right">{debitLabel}</th>
            <th className="px-4 py-3 text-right">{creditLabel}</th>
            <th className="px-4 py-3 text-right">{balanceLabel}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={i} className={i === 0 ? 'bg-slate-50/50' : ''}>
              <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{r.date ? date(r.date) : '—'}</td>
              <td className="px-4 py-2.5">
                <p className="font-medium text-slate-800">{r.type}</p>
                <p className="text-xs text-slate-500">{r.description}</p>
              </td>
              <td className="px-4 py-2.5 font-mono text-xs text-slate-600">{r.reference}</td>
              <td className="px-4 py-2.5 text-right tabular-nums">{Number(r.debit) ? money(r.debit) : ''}</td>
              <td className="px-4 py-2.5 text-right tabular-nums text-brand-700">{Number(r.credit) ? money(r.credit) : ''}</td>
              <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{money(r.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
