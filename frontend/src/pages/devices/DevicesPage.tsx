import { Barcode, CheckCircle2, Printer, RefreshCw, ScanBarcode, XCircle } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Card, PageHeader } from '@/components/ui/Feedback'
import { SelectInput, Switch, TextInput } from '@/components/ui/Field'
import { listPrinters, openCashDrawer, printLabels, printReceipt } from '@/lib/printing'
import type { Invoice } from '@/lib/types'
import { useDevices } from '@/stores/devices'
import { toast } from '@/stores/toast'

const sampleInvoice: Invoice = {
  id: 0, invoice_no: 'TEST-0001', sold_at: new Date().toISOString(), status: 'completed', reprint: false, print_count: 1,
  customer: null, cashier: 'Test', subtotal: '150.00', item_discount: '0.00', bill_discount: '0.00', promo_code: null, promo_discount: '0.00',
  vat_total: '0.00', rounding: '0.00', total: '150.00', tendered: '200.00', paid: '150.00', change: '50.00', due: '0.00', returned_total: '0.00',
  cost_total: null, returns: [], void_reason: null, voided_by: null, voided_at: null, note: 'This is a test print.',
  items: [
    { id: 1, product_id: 1, name: 'Test item one', quantity: '2', unit_price: '50.00', discount: '0.00', vat_percent: '0', vat_amount: '0.00', line_total: '100.00', paid_value: '100.00', returned_quantity: '0', cost_total: null },
    { id: 2, product_id: 2, name: 'Test item two', quantity: '1', unit_price: '50.00', discount: '0.00', vat_percent: '0', vat_amount: '0.00', line_total: '50.00', paid_value: '50.00', returned_quantity: '0', cost_total: null },
  ],
  payments: [{ method: 'cash', label: 'Cash', amount: '200.00', transaction_ref: null }],
}

/** PRS-01..07: printers, label size and scanner for THIS computer (saved in this browser). */
export function DevicesPage() {
  const { devices: d, update, reset } = useDevices()
  const qz = useQuery({ queryKey: ['qz-printers'], queryFn: listPrinters, retry: false, staleTime: 60_000 })
  const printers = qz.data ?? null
  const qzError = qz.error instanceof Error ? qz.error.message : ''
  const finding = qz.isFetching
  const find = () => qz.refetch()

  const printerSelect = (label: string, value: string, onChange: (v: string) => void) => (
    <SelectInput label={label} value={value} onChange={(e) => onChange(e.target.value)} hint={printers ? undefined : 'Without QZ Tray, the browser print window opens instead.'}>
      <option value="">Browser print window (choose each time)</option>
      {value && !printers?.includes(value) && <option value={value}>{value} (not found now)</option>}
      {printers?.map((p) => <option key={p}>{p}</option>)}
    </SelectInput>
  )

  return (
    <>
      <PageHeader
        title="Printers & scanner"
        description="These settings are for this computer only. Set them on every counter PC."
        actions={<Button variant="ghost" onClick={() => { reset(); toast.info('Back to the default device settings.') }}>Reset to defaults</Button>}
      />

      <Card className="mb-6 flex flex-wrap items-center gap-4 p-5">
        {printers ? <CheckCircle2 className="size-6 text-brand-600" /> : <XCircle className="size-6 text-brand-500" />}
        <div className="flex-1 text-sm">
          {printers ? (
            <p className="font-medium text-slate-900">QZ Tray connected · {printers.length} printers found. Receipts print without a dialog.</p>
          ) : (
            <>
              <p className="font-medium text-slate-900">QZ Tray is not connected</p>
              <p className="text-slate-500">{qzError || (finding ? 'Checking…' : '')} To print silently, install QZ Tray from qz.io on this PC and allow this site when it asks.</p>
            </>
          )}
        </div>
        <Button variant="secondary" loading={finding} icon={<RefreshCw className="size-4" />} onClick={find}>Check again</Button>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="space-y-4 p-6">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Printer className="size-5 text-brand-600" /> Receipt printer</h2>
          {printerSelect('Printer', d.receiptPrinter, (v) => update({ receiptPrinter: v }))}
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectInput label="Paper" value={d.paperWidth} onChange={(e) => update({ paperWidth: e.target.value as typeof d.paperWidth })}>
              <option value="">Same as shop setting</option>
              <option value="80mm">80 mm</option>
              <option value="58mm">58 mm</option>
              <option value="A4">A4</option>
            </SelectInput>
            <TextInput label="Copies" type="number" min="1" max="5" value={d.copies} onChange={(e) => update({ copies: Math.min(5, Math.max(1, Number(e.target.value) || 1)) })} />
          </div>
          <Switch label="Print after every sale" description="Turn off to print only when you press Reprint." checked={d.autoPrint} onChange={(v) => update({ autoPrint: v })} />
          <Switch label="Open the cash drawer on cash sales" description="The drawer must be plugged into the receipt printer." checked={d.openDrawer} onChange={(v) => update({ openDrawer: v })} />
          <Switch label="Print the shop logo" checked={d.printLogo} onChange={(v) => update({ printLogo: v })} />
          <div className="flex flex-wrap gap-2 pt-2">
            <Button variant="secondary" onClick={() => printReceipt(sampleInvoice).catch((e) => toast.error(String(e?.message ?? e)))}>Print a test receipt</Button>
            <Button variant="ghost" disabled={!d.receiptPrinter} onClick={async () => {
                const ok = await openCashDrawer(d.receiptPrinter).catch(() => false)
                if (ok) toast.success('Drawer signal sent.')
                else toast.error('Could not reach the printer through QZ Tray.')
              }}>
              Test cash drawer
            </Button>
          </div>
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="flex items-center gap-2 font-semibold text-slate-900"><Barcode className="size-5 text-brand-600" /> Barcode label printer</h2>
          {printerSelect('Printer', d.labelPrinter, (v) => update({ labelPrinter: v }))}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextInput label="Label width (mm)" type="number" min="20" max="110" value={d.labelWidthMm} onChange={(e) => update({ labelWidthMm: Number(e.target.value) || 38 })} />
            <TextInput label="Label height (mm)" type="number" min="10" max="80" value={d.labelHeightMm} onChange={(e) => update({ labelHeightMm: Number(e.target.value) || 25 })} />
          </div>
          <Switch label="Show product name" checked={d.labelShowName} onChange={(v) => update({ labelShowName: v })} />
          <Switch label="Show price" checked={d.labelShowPrice} onChange={(v) => update({ labelShowPrice: v })} />
          <Button variant="secondary" onClick={() => printLabels([{ name: 'Test product 500g', barcode: '8901234567897', sale_price: '120', copies: 1 }]).catch((e) => toast.error(String(e?.message ?? e)))}>
            Print a test label
          </Button>
        </Card>

        <ScannerCard />
      </div>
    </>
  )
}

function ScannerCard() {
  const { devices: d, update } = useDevices()
  const [last, setLast] = useState<{ code: string; ms: number; scanner: boolean } | null>(null)
  const [noEnter, setNoEnter] = useState(false)
  const times = useRef<number[]>([])
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const [value, setValue] = useState('')

  return (
    <Card className="space-y-4 p-6">
      <h2 className="flex items-center gap-2 font-semibold text-slate-900"><ScanBarcode className="size-5 text-brand-600" /> Barcode scanner</h2>
      <p className="text-sm text-slate-500">Most USB scanners work like a keyboard and need no setup. Scan something into the box below to test.</p>
      <input
        value={value}
        placeholder="Click here and scan a barcode"
        aria-label="Scanner test"
        onKeyDown={(e) => {
          clearTimeout(timer.current)
          if (e.key === 'Enter') {
            e.preventDefault()
            setNoEnter(false)
            const t = times.current
            const gaps = t.slice(1).map((x, i) => x - t[i])
            const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0
            setLast({ code: value, ms: Math.round(avg), scanner: value.length >= d.scannerMinLength && avg <= d.scannerMaxGapMs })
            setValue('')
            times.current = []
          } else if (e.key.length === 1) {
            times.current.push(performance.now())
            // A scan that never ends with Enter: the scanner needs its "Enter suffix" turned on.
            timer.current = setTimeout(() => times.current.length >= d.scannerMinLength && setNoEnter(true), 800)
          }
        }}
        onChange={(e) => setValue(e.target.value)}
        className="w-full rounded-xl border-2 border-dashed border-brand-300 px-4 py-3 font-mono text-lg focus:border-brand-500 focus:outline-none"
      />
      {noEnter && (
        <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
          The code came in but no Enter key followed. Scan the “Add Enter / CR suffix” setup barcode in your scanner's manual, then test again.
        </div>
      )}
      {last && !noEnter && (
        <div className={last.scanner ? 'rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-800' : 'rounded-xl bg-brand-50 px-4 py-3 text-sm text-brand-900'}>
          Read <b className="font-mono">{last.code}</b> · Enter received ✔ · about {last.ms} ms between keys.{' '}
          {last.scanner ? 'Recognised as a scanner. ✔' : 'This looked like typing. If it was the scanner, raise the “time between keys” below.'}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="Shortest barcode" type="number" min="1" max="30" value={d.scannerMinLength} onChange={(e) => update({ scannerMinLength: Number(e.target.value) || 4 })} />
        <TextInput label="Time between keys (ms)" hint="Faster than this counts as a scanner" type="number" min="10" max="200" value={d.scannerMaxGapMs} onChange={(e) => update({ scannerMaxGapMs: Number(e.target.value) || 40 })} />
      </div>
      <Switch label="Beep when a barcode is not found" checked={d.beepOnError} onChange={(v) => update({ beepOnError: v })} />
    </Card>
  )
}
