import { Minus, Plus, Printer, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ProductPicker } from '@/components/ProductPicker'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { labelsHtml, printLabels, type LabelItem } from '@/lib/printing'
import type { Product } from '@/lib/types'
import { useDevices } from '@/stores/devices'
import { toast } from '@/stores/toast'

/** PRD-03: print barcode stickers for one or many products. */
export function LabelPrintModal({ open, initial, onClose }: { open: boolean; initial: Product[]; onClose: () => void }) {
  const devices = useDevices((s) => s.devices)
  const [items, setItems] = useState<(LabelItem & { id: number })[]>(() =>
    initial.map((p) => ({ id: p.id, name: p.name, barcode: p.barcode, sale_price: p.sale_price, copies: Math.max(1, Math.min(100, Math.round(Number(p.stock_qty)) || 1)) })),
  )
  const [busy, setBusy] = useState(false)

  const add = (p: Product) =>
    setItems((list) => (list.some((i) => i.id === p.id) ? list.map((i) => (i.id === p.id ? { ...i, copies: i.copies + 1 } : i)) : [...list, { id: p.id, name: p.name, barcode: p.barcode, sale_price: p.sale_price, copies: 1 }]))
  const setCopies = (id: number, copies: number) => setItems((list) => list.map((i) => (i.id === id ? { ...i, copies: Math.max(1, Math.min(500, copies || 1)) } : i)))
  const total = items.reduce((s, i) => s + i.copies, 0)

  return (
    <Modal
      open={open}
      size="lg"
      title="Print barcode labels"
      description={`Label size ${devices.labelWidthMm} × ${devices.labelHeightMm} mm${devices.labelPrinter ? ` on ${devices.labelPrinter}` : ' (browser print window)'}.`}
      onClose={onClose}
      onSubmit={async () => {
        setBusy(true)
        try {
          await printLabels(items)
        } catch (e) {
          toast.error(e instanceof Error ? e.message : 'Printing failed.')
        } finally {
          setBusy(false)
        }
      }}
      footer={
        <>
          <Link to="/devices" className="mr-auto self-center text-sm text-brand-700 hover:underline">Label size & printer</Link>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button type="submit" loading={busy} disabled={!items.length} icon={<Printer className="size-4" />}>Print {total} labels</Button>
        </>
      }
    >
      <ProductPicker onPick={add} placeholder="Add another product (scan or type)" />
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">Add the products you need labels for.</p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{i.name}</p>
                <p className="font-mono text-xs text-slate-500">{i.barcode}</p>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" aria-label="Fewer" className="rounded-md p-1 text-slate-500 hover:bg-slate-100" onClick={() => setCopies(i.id, i.copies - 1)}><Minus className="size-4" /></button>
                <input type="number" min="1" max="500" value={i.copies} aria-label={`Labels for ${i.name}`} onChange={(e) => setCopies(i.id, Number(e.target.value))} className="w-16 rounded-md border border-slate-300 px-2 py-1 text-center" />
                <button type="button" aria-label="More" className="rounded-md p-1 text-slate-500 hover:bg-slate-100" onClick={() => setCopies(i.id, i.copies + 1)}><Plus className="size-4" /></button>
              </div>
              <button type="button" aria-label={`Remove ${i.name}`} className="rounded-md p-1 text-slate-400 hover:text-red-600" onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))}><X className="size-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {items[0] && (
        <div>
          <p className="mb-1 text-xs font-medium text-slate-500">Preview</p>
          <iframe title="Label preview" className="h-32 w-full rounded-lg bg-slate-50 ring-1 ring-slate-200" srcDoc={labelsHtml([{ ...items[0], copies: 1 }])} />
        </div>
      )}
    </Modal>
  )
}
