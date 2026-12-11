import { ScanBarcode, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Feedback'
import { api, errorMessage } from '@/lib/api'
import { beep } from '@/lib/printing'
import type { Invoice } from '@/lib/types'

/** SAL-05: find the bill by scanning the barcode on the receipt or typing its number. */
export function ReturnLookupPage() {
  const navigate = useNavigate()
  const [no, setNo] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const find = async () => {
    if (!no.trim()) return
    setBusy(true)
    setError('')
    try {
      const sale = (await api.get<{ data: Invoice }>(`sales/invoice/${encodeURIComponent(no.trim())}`)).data.data
      navigate(`/sales/${sale.id}?return=1`)
    } catch (e) {
      beep()
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="Take a return" description="Scan the barcode on the customer's receipt, or type the bill number." />
      <Card className="mx-auto max-w-xl p-8">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            find()
          }}
          className="space-y-4"
        >
          <div className="relative">
            <ScanBarcode className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-brand-600" />
            <input
              autoFocus
              value={no}
              onChange={(e) => setNo(e.target.value.toUpperCase())}
              placeholder="INV-20261211-0001"
              aria-label="Bill number"
              className="w-full rounded-xl border-2 border-brand-200 py-4 pr-4 pl-14 font-mono text-lg focus:border-brand-500 focus:outline-none"
            />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" className="w-full py-3" loading={busy} icon={<Undo2 className="size-4" />}>Find bill</Button>
        </form>
        <p className="mt-6 text-center text-xs text-slate-500">You can also open any bill from Sales and press “Take return”.</p>
      </Card>
    </>
  )
}
