import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { TextArea, TextInput } from '@/components/ui/Field'
import { Modal } from '@/components/ui/Modal'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { ShiftSummary } from '@/lib/types'
import { toast } from '@/stores/toast'

/** POS-12: start the day with the cash in the drawer. */
export function OpenShiftModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [cash, setCash] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const save = useMutation({
    mutationFn: async () => (await api.post<{ message: string }>('shifts/open', { opening_cash: cash || 0 })).data,
    onSuccess: (res) => {
      toast.success(res.message)
      qc.invalidateQueries({ queryKey: ['shift'] })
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
      title="Start shift"
      description="Count the cash in the drawer before the first sale."
      onClose={onClose}
      onSubmit={() => save.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Not now</Button>
          <Button type="submit" loading={save.isPending}>Start shift</Button>
        </>
      }
    >
      <TextInput label="Opening cash" type="number" min="0" step="any" autoFocus value={cash} error={errors.opening_cash} onChange={(e) => setCash(e.target.value)} />
    </Modal>
  )
}

/** POS-12: end of day: expected vs counted cash. */
export function CloseShiftModal({ shift, onClose }: { shift: ShiftSummary; onClose: () => void }) {
  const qc = useQueryClient()
  const { money, date } = useFormat()
  const [counted, setCounted] = useState('')
  const [note, setNote] = useState('')
  const [result, setResult] = useState<ShiftSummary | null>(null)
  const save = useMutation({
    mutationFn: async () => (await api.post<{ message: string; data: ShiftSummary }>('shifts/close', { counted_cash: counted || 0, note })).data,
    onSuccess: (res) => {
      toast.success(res.message)
      setResult(res.data)
      qc.invalidateQueries({ queryKey: ['shift'] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const s = result ?? shift
  const diff = Number(counted || 0) - Number(shift.expected_cash)

  return (
    <Modal
      open
      title={result ? 'Shift closed' : 'Close shift'}
      description={`Started ${date(s.opened_at, true)}`}
      onClose={onClose}
      onSubmit={result ? undefined : () => save.mutate()}
      footer={
        result ? (
          <>
            <Button variant="secondary" onClick={() => window.print()}>Print</Button>
            <Button onClick={onClose}>Done</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={save.isPending}>Close shift</Button>
          </>
        )
      }
    >
      <div className="rounded-xl bg-slate-50 p-4 text-sm">
        <div className="flex justify-between"><span>Bills</span><b>{s.bills}</b></div>
        <div className="flex justify-between"><span>Sales total</span><b>{money(s.sales_total)}</b></div>
        {Number(s.due_given) > 0 && <div className="flex justify-between"><span>Sold on due</span><b>{money(s.due_given)}</b></div>}
        <div className="my-2 border-t border-slate-200" />
        {s.methods.map((m) => (
          <div key={m.method} className="flex justify-between">
            <span>{m.label}</span>
            <span>
              {money(m.sales)}
              {Number(m.due_collected) > 0 && ` + ${money(m.due_collected)} dues`}
              {Number(m.refunds) > 0 && ` − ${money(m.refunds)} refunds`}
            </span>
          </div>
        ))}
        <div className="my-2 border-t border-slate-200" />
        <div className="flex justify-between"><span>Opening cash</span><span>{money(s.opening_cash)}</span></div>
        <div className="flex justify-between text-base"><span>Cash that should be in the drawer</span><b>{money(s.expected_cash)}</b></div>
        {result && (
          <>
            <div className="flex justify-between"><span>Counted</span><b>{money(result.counted_cash)}</b></div>
            <div className={`flex justify-between font-semibold ${Number(result.difference) < 0 ? 'text-red-600' : 'text-brand-700'}`}>
              <span>{Number(result.difference) < 0 ? 'Short' : Number(result.difference) > 0 ? 'Extra' : 'Difference'}</span>
              <span>{money(Math.abs(Number(result.difference)))}</span>
            </div>
          </>
        )}
      </div>
      {!result && (
        <>
          <TextInput label="Cash counted in the drawer" type="number" min="0" step="any" autoFocus value={counted} onChange={(e) => setCounted(e.target.value)} />
          {counted !== '' && (
            <p className={`text-sm font-medium ${diff < 0 ? 'text-red-600' : diff > 0 ? 'text-brand-600' : 'text-brand-700'}`}>
              {diff === 0 ? 'Cash matches exactly.' : diff < 0 ? `${money(-diff)} short` : `${money(diff)} extra`}
            </p>
          )}
          <TextArea label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
        </>
      )}
    </Modal>
  )
}
