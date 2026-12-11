import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import {
  ArrowLeft,
  Banknote,
  CirclePause,
  Clock,
  Loader2,
  Minus,
  Percent,
  Plus,
  Printer,
  ScanBarcode,
  TicketPercent,
  Trash2,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Feedback'
import { ConfirmDialog, Modal } from '@/components/ui/Modal'
import { api, errorMessage } from '@/lib/api'
import { useDocumentTitle, useShopName } from '@/lib/branding'
import { useFormat } from '@/lib/format'
import { beep, printReceipt } from '@/lib/printing'
import type { Customer, Invoice, PaymentMethod, PosProduct, ShiftSummary } from '@/lib/types'
import { CustomerForm } from '@/pages/customers/CustomersPage'
import { useAuth, useCan } from '@/stores/auth'
import { useDevices } from '@/stores/devices'
import { toast } from '@/stores/toast'
import { Select } from '@/components/ui/Select'
import { useCatalogOpen } from './catalogOpen'
import { type PosCategory, ProductCatalog, ProductThumb } from './ProductCatalog'
import { CloseShiftModal, OpenShiftModal } from './ShiftModals'

interface CartLine {
  product: PosProduct
  quantity: string
  discount_type: 'amount' | 'percent'
  discount_value: string
}

interface HeldBill {
  id: string
  at: string
  lines: CartLine[]
  customer: Pick<Customer, 'id' | 'name' | 'phone' | 'due' | 'due_limit'> | null
  billDiscount: { type: 'amount' | 'percent'; value: string }
  promo: string
}

interface Preview {
  subtotal: string
  item_discount: string
  bill_discount: string
  promo_code: string | null
  promo_discount: string
  vat_total: string
  rounding: string
  total: string
}

const HOLD_KEY = 'supershop-held-bills'

function loadHeld(): HeldBill[] {
  try {
    return JSON.parse(localStorage.getItem(HOLD_KEY) ?? '[]') as HeldBill[]
  } catch {
    return []
  }
}

function round(n: number, d = 2) {
  return Math.round(n * 10 ** d) / 10 ** d
}

/** The counter screen (POS-01..12). Barcode scanners type the code and press Enter. */
export function PosPage() {
  const can = useCan()
  const qc = useQueryClient()
  const { money, qty, date } = useFormat()
  const settings = useAuth((s) => s.settings)
  const user = useAuth((s) => s.user)
  const devices = useDevices((s) => s.devices)
  const scanRef = useRef<HTMLInputElement>(null)
  const shopName = useShopName()
  useDocumentTitle('Counter')
  const [catalogOpen, toggleCatalog] = useCatalogOpen()

  const [lines, setLines] = useState<CartLine[]>([])
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<PosProduct[]>([])
  const [searching, setSearching] = useState(false)
  const [customer, setCustomer] = useState<HeldBill['customer']>(null)
  const [billDiscount, setBillDiscount] = useState<HeldBill['billDiscount']>({
    type: 'amount',
    value: '',
  })
  const [promo, setPromo] = useState('')
  const [promoInput, setPromoInput] = useState('')
  const [held, setHeld] = useState<HeldBill[]>(loadHeld)
  const [paying, setPaying] = useState(false)
  const [discountOpen, setDiscountOpen] = useState(false)
  const [customerOpen, setCustomerOpen] = useState(false)
  const [addCustomer, setAddCustomer] = useState(false)
  const [heldOpen, setHeldOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [shiftOpen, setShiftOpen] = useState(false)
  const [closingShift, setClosingShift] = useState<ShiftSummary | null>(null)
  const [lastSale, setLastSale] = useState<Invoice | null>(null)

  const boot = useQuery({
    queryKey: ['pos', 'bootstrap'],
    queryFn: async () =>
      (
        await api.get<{
          payment_methods: PaymentMethod[]
          pos: {
            max_discount_percent: number
            require_shift: boolean
            auto_print: boolean
            allow_due_sale: boolean
          }
          can_discount_over_limit: boolean
          categories: PosCategory[]
        }>('pos/bootstrap')
      ).data,
  }).data
  const shift = useQuery({
    queryKey: ['shift', 'current'],
    queryFn: async () => (await api.get<{ data: ShiftSummary | null }>('shifts/current')).data.data,
  })
  const methods = boot?.payment_methods ?? settings?.pos?.payment_methods ?? [{ key: 'cash', label: 'Cash', needs_reference: false }]
  const mustOpenShift = !!boot?.pos.require_shift && shift.isFetched && !shift.data

  const focusScan = useCallback(() => setTimeout(() => scanRef.current?.focus(), 30), [])
  useEffect(() => localStorage.setItem(HOLD_KEY, JSON.stringify(held)), [held])

  /* ---------- totals: server preview is the truth (VAT, promo, rounding) ---------- */
  const cartBody = useMemo(
    () => ({
      customer_id: customer?.id ?? null,
      items: lines.map((l) => ({
        product_id: l.product.id,
        quantity: l.quantity || 0,
        discount_type: l.discount_type,
        discount_value: l.discount_value || 0,
      })),
      bill_discount_type: billDiscount.type,
      bill_discount_value: billDiscount.value || 0,
      promo_code: promo || null,
    }),
    [lines, customer, billDiscount, promo],
  )
  const [debouncedBody, setDebouncedBody] = useState(cartBody)
  useEffect(() => {
    const t = setTimeout(() => setDebouncedBody(cartBody), 200)
    return () => clearTimeout(t)
  }, [cartBody])
  const validCart = debouncedBody.items.length > 0 && debouncedBody.items.every((i) => Number(i.quantity) > 0)
  const preview = useQuery({
    queryKey: ['pos', 'preview', debouncedBody],
    queryFn: async () => (await api.post<Preview>('pos/preview', debouncedBody)).data,
    enabled: validCart,
    retry: false,
    placeholderData: (prev) => prev,
  })
  // Why the server will not accept this cart right now (promo no longer valid, too much discount, no stock…).
  const cartError = validCart && preview.isError ? errorMessage(preview.error) : null

  // Local estimate while the preview loads, so the screen never shows stale numbers for long.
  const local = useMemo(() => {
    let subtotal = 0
    let lineDisc = 0
    for (const l of lines) {
      const gross = Number(l.quantity || 0) * Number(l.product.sale_price)
      const d = l.discount_type === 'percent' ? (gross * Math.min(100, Number(l.discount_value || 0))) / 100 : Number(l.discount_value || 0)
      subtotal += gross
      lineDisc += Math.min(d, gross)
    }
    const after = subtotal - lineDisc
    const bill =
      billDiscount.type === 'percent' ? (after * Math.min(100, Number(billDiscount.value || 0))) / 100 : Math.min(after, Number(billDiscount.value || 0))
    return {
      subtotal: round(subtotal),
      discount: round(lineDisc + bill),
      discountPercent: subtotal ? ((lineDisc + bill) / subtotal) * 100 : 0,
    }
  }, [lines, billDiscount])
  const totals = validCart && preview.data && !preview.isError ? preview.data : null
  const total = Number(totals?.total ?? local.subtotal - local.discount)
  const overLimit = !!boot && !boot.can_discount_over_limit && local.discountPercent > Number(boot.pos.max_discount_percent) + 0.001

  /* ---------- adding products ---------- */
  const addProduct = useCallback(
    (p: PosProduct, count = 1) => {
      setLines((prev) => {
        const i = prev.findIndex((l) => l.product.id === p.id)
        if (i >= 0) {
          const next = [...prev]
          next[i] = {
            ...next[i],
            quantity: String(round(Number(next[i].quantity || 0) + count, 3)),
          }
          // Move the touched line to the top so the cashier sees it.
          const [line] = next.splice(i, 1)
          return [line, ...next]
        }
        return [
          {
            product: p,
            quantity: String(count),
            discount_type: 'amount',
            discount_value: '',
          },
          ...prev,
        ]
      })
      const already = lines.find((l) => l.product.id === p.id)
      const wanted = Number(already?.quantity ?? 0) + count
      if (wanted > Number(p.sellable_qty) && !settings?.stock.allow_negative_stock) {
        beep()
        toast.warning(
          Number(p.expired_qty) > 0
            ? `Only ${qty(p.sellable_qty)} ${p.unit ?? ''} of ${p.name} can be sold; ${qty(p.expired_qty)} more are expired.`
            : `Only ${qty(p.sellable_qty)} ${p.unit ?? ''} of ${p.name} in stock.`,
        )
      } else beep(true)
    },
    [lines, qty, settings?.stock.allow_negative_stock],
  )

  const scan = useCallback(
    async (raw: string) => {
      const code = raw.trim()
      if (!code) return
      setTerm('')
      setResults([])
      try {
        const res = await api.get<{ data: PosProduct }>(`pos/scan/${encodeURIComponent(code)}`)
        addProduct(res.data.data, Number(res.data.data.scan_quantity ?? 1))
      } catch {
        // POS-03: not a barcode: beep, then try it as a name.
        const found = (
          await api.get<{ data: PosProduct[] }>('pos/products', {
            params: { q: code },
          })
        ).data.data
        if (found.length === 1) addProduct(found[0])
        else {
          beep()
          if (found.length === 0) toast.error(`Nothing found for “${code}”.`)
          setTerm(code)
          setResults(found)
        }
      }
      focusScan()
    },
    [addProduct, focusScan],
  )

  // Results belong to what is typed: clearing the box closes the list.
  // With the product grid open, the grid shows the matches; the drop-down list is for when it is hidden.
  const shownResults = !catalogOpen && term.trim().length >= 2 ? results : []

  // Live name search while typing (not for scanner bursts, which end with Enter quickly).
  useEffect(() => {
    const t = term.trim()
    if (t.length < 2 || /^\d{6,}$/.test(t)) return
    const timer = setTimeout(async () => {
      setSearching(true)
      try {
        setResults(
          (
            await api.get<{ data: PosProduct[] }>('pos/products', {
              params: { q: t },
            })
          ).data.data,
        )
      } finally {
        setSearching(false)
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [term])

  // PRS-06: a scanner types much faster than a person. Catch scans even when the focus is not in the scan box.
  useEffect(() => {
    let buffer = ''
    let last = 0
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target === scanRef.current) return
      if (paying || discountOpen || customerOpen || addCustomer || heldOpen) return
      const now = Date.now()
      if (now - last > devices.scannerMaxGapMs * 3) buffer = ''
      last = now
      if (e.key === 'Enter') {
        if (buffer.length >= devices.scannerMinLength) {
          e.preventDefault()
          scan(buffer)
        }
        buffer = ''
      } else if (e.key.length === 1) {
        buffer += e.key
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [scan, devices.scannerMaxGapMs, devices.scannerMinLength, paying, discountOpen, customerOpen, addCustomer, heldOpen])

  /* ---------- hold / resume (POS-08) ---------- */
  const reset = useCallback(() => {
    setLines([])
    setCustomer(null)
    setBillDiscount({ type: 'amount', value: '' })
    setPromo('')
    setPromoInput('')
    setTerm('')
    setResults([])
    focusScan()
  }, [focusScan])

  const hold = useCallback(() => {
    if (lines.length === 0) return toast.info('The cart is empty.')
    setHeld((h) => [
      {
        id: String(Date.now()),
        at: new Date().toISOString(),
        lines,
        customer,
        billDiscount,
        promo,
      },
      ...h,
    ])
    toast.success('Bill put on hold. Resume it from "Held bills".')
    reset()
  }, [lines, customer, billDiscount, promo, reset])

  const resume = (b: HeldBill) => {
    if (lines.length > 0)
      setHeld((h) => [
        {
          id: String(Date.now()),
          at: new Date().toISOString(),
          lines,
          customer,
          billDiscount,
          promo,
        },
        ...h.filter((x) => x.id !== b.id),
      ])
    else setHeld((h) => h.filter((x) => x.id !== b.id))
    setLines(b.lines)
    setCustomer(b.customer)
    setBillDiscount(b.billDiscount)
    setPromo(b.promo)
    setPromoInput(b.promo)
    setHeldOpen(false)
    focusScan()
  }

  /* ---------- keyboard shortcuts (POS-09) ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault()
        if (lines.length) setPaying(true)
      } else if (e.key === 'F4') {
        e.preventDefault()
        hold()
      } else if (e.key === 'F8') {
        e.preventDefault()
        setDiscountOpen(true)
      } else if (e.key === 'F9') {
        e.preventDefault()
        setCustomerOpen(true)
      } else if (e.key === 'F1') {
        e.preventDefault()
        scanRef.current?.focus()
      } else if (e.key === 'Escape' && !paying && !discountOpen && !customerOpen && !heldOpen && !addCustomer) {
        if (results.length) setResults([])
        else if (lines.length) setClearing(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lines.length, hold, paying, discountOpen, customerOpen, heldOpen, addCustomer, results.length])

  const updateLine = (id: number, patch: Partial<CartLine>) => setLines((ls) => ls.map((l) => (l.product.id === id ? { ...l, ...patch } : l)))

  /* ---------- checkout ---------- */
  const onSold = async (invoice: Invoice, hadCash: boolean) => {
    setLastSale(invoice)
    qc.invalidateQueries({ queryKey: ['shift'] })
    qc.invalidateQueries({ queryKey: ['sales'] })
    reset()
    if (boot?.pos.auto_print !== false && devices.autoPrint) {
      try {
        await printReceipt(invoice, { openDrawer: hadCash })
      } catch (e) {
        toast.error(`Sale saved, but printing failed: ${e instanceof Error ? e.message : 'printer error'}. Use Reprint.`)
      }
    }
  }

  return (
    <div className="flex h-full flex-col bg-card">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-card px-4">
        <div className="flex items-center gap-3">
          <Link to="/" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Back to dashboard">
            <ArrowLeft className="size-5" />
          </Link>
          <div>
            <p className="text-sm font-semibold text-slate-900">{shopName} · Counter</p>
            <p className="text-xs text-slate-500">{user?.name}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {shift.data ? (
            <button
              type="button"
              onClick={() => setClosingShift(shift.data!)}
              className="hidden items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 sm:flex"
            >
              <Clock className="size-4 text-brand-600" /> Shift since {date(shift.data.opened_at, true).split(', ')[1]} · {shift.data.bills} bills
            </button>
          ) : (
            <Button size="sm" variant="secondary" icon={<Clock className="size-4" />} onClick={() => setShiftOpen(true)}>
              Start shift
            </Button>
          )}
          <Button size="sm" variant="secondary" icon={<CirclePause className="size-4" />} onClick={() => setHeldOpen(true)}>
            Held bills {held.length > 0 && <span className="rounded-full bg-brand-100 px-1.5 text-xs text-brand-800">{held.length}</span>}
          </Button>
          {lastSale && (
            <Button
              size="sm"
              variant="secondary"
              icon={<Printer className="size-4" />}
              onClick={async () => {
                const fresh = (await api.post<{ data: Invoice }>(`sales/${lastSale.id}/reprint`)).data.data
                await printReceipt(fresh, { reprint: true })
              }}
            >
              Reprint last
            </Button>
          )}
          {can('sales.return') && (
            <Link to="/sales/return">
              <Button size="sm" variant="ghost">
                Return
              </Button>
            </Link>
          )}
        </div>
      </header>

      {mustOpenShift && (
        <div className="flex items-center justify-between bg-brand-50 px-4 py-2 text-sm text-brand-800">
          The shop requires a shift before selling.
          <Button size="sm" onClick={() => setShiftOpen(true)}>
            Start shift
          </Button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-4 p-4 lg:grid-cols-[1fr_380px]">
        {/* Left: scan + cart */}
        <section className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-card">
          <div className="relative border-b border-slate-100 p-3">
            <ScanBarcode className="pointer-events-none absolute top-1/2 left-6 size-6 -translate-y-1/2 text-brand-600" />
            <input
              ref={scanRef}
              autoFocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (results.length === 1 && term.trim() && !/^\d{6,}$/.test(term.trim())) {
                    addProduct(results[0])
                    setTerm('')
                    setResults([])
                  } else scan(term)
                }
              }}
              placeholder="Scan barcode or type product name  (F1)"
              aria-label="Scan or search product"
              className="w-full rounded-xl border-2 border-brand-200 bg-brand-50/40 py-3.5 pr-10 pl-12 text-lg focus:border-brand-500 focus:outline-none"
            />
            {searching && <Loader2 className="absolute top-1/2 right-6 size-5 -translate-y-1/2 animate-spin text-slate-400" />}
            {shownResults.length > 0 && (
              <div className="absolute inset-x-3 top-full z-20 mt-1 max-h-96 overflow-y-auto rounded-xl border border-slate-200 bg-card shadow-xl">
                {shownResults.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      addProduct(p)
                      setTerm('')
                      setResults([])
                      focusScan()
                    }}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-brand-50"
                  >
                    <ProductThumb product={p} className="size-11" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-slate-900">{p.name}</span>
                      <span className="text-xs text-slate-500">
                        {p.sku} · {p.barcode}
                        {p.category && ` · ${[p.category, p.subcategory].filter(Boolean).join(' › ')}`}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className="block font-semibold">{money(p.sale_price)}</span>
                      <span className={clsx('text-xs', Number(p.sellable_qty) > 0 ? 'text-slate-500' : 'text-red-600')}>
                        {Number(p.sellable_qty) > 0 ? `${qty(p.sellable_qty)} ${p.unit ?? ''} left` : 'Out of stock'}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <ProductCatalog
            categories={boot?.categories ?? []}
            search={term}
            open={catalogOpen}
            onToggle={toggleCatalog}
            onPick={(p) => {
              addProduct(p)
              focusScan()
            }}
          />

          <div className="min-h-0 flex-1 overflow-y-auto">
            {lines.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center p-10 text-center text-slate-400">
                <ScanBarcode className="mb-3 size-14" />
                <p className="text-lg font-medium text-slate-600">Scan a product to start</p>
                <p className="mt-1 text-sm">F2 pay · F4 hold · F8 discount · F9 customer · Esc clear</p>
              </div>
            ) : (
              <table className="min-w-full text-sm">
                <thead className="sticky top-0 border-b border-slate-200 bg-card text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                  <tr>
                    <th className="px-4 py-2">Item</th>
                    <th className="px-2 py-2 text-center">Qty</th>
                    <th className="px-2 py-2">Discount</th>
                    <th className="px-4 py-2 text-right">Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((l) => {
                    const gross = Number(l.quantity || 0) * Number(l.product.sale_price)
                    const disc = l.discount_type === 'percent' ? (gross * Number(l.discount_value || 0)) / 100 : Number(l.discount_value || 0)
                    const short = Number(l.quantity) > Number(l.product.sellable_qty) && !settings?.stock.allow_negative_stock
                    const step = l.product.allow_decimal ? 0.5 : 1
                    return (
                      <tr key={l.product.id} className={short ? 'bg-red-50/60' : ''}>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <ProductThumb product={l.product} className="size-9" />
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900">{l.product.name}</p>
                              <p className="text-xs text-slate-500">
                                {money(l.product.sale_price)} / {l.product.unit ?? 'unit'}
                                {Number(l.product.vat_percent) > 0 && ` · VAT ${Number(l.product.vat_percent)}%`}
                                {short && <span className="ml-1 font-medium text-red-600">· only {qty(l.product.sellable_qty)} in stock</span>}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              aria-label="Less"
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                              onClick={() =>
                                updateLine(l.product.id, {
                                  quantity: String(Math.max(step, round(Number(l.quantity) - step, 3))),
                                })
                              }
                            >
                              <Minus className="size-4" />
                            </button>
                            <input
                              type="number"
                              min="0"
                              step={l.product.allow_decimal ? 'any' : 1}
                              value={l.quantity}
                              aria-label={`Quantity of ${l.product.name}`}
                              onChange={(e) =>
                                updateLine(l.product.id, {
                                  quantity: l.product.allow_decimal ? e.target.value : e.target.value.replace(/\..*/, ''),
                                })
                              }
                              onKeyDown={(e) => e.key === 'Enter' && focusScan()}
                              className="w-16 rounded-md border border-slate-300 px-1.5 py-1 text-center"
                            />
                            <button
                              type="button"
                              aria-label="More"
                              className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
                              onClick={() =>
                                updateLine(l.product.id, {
                                  quantity: String(round(Number(l.quantity) + step, 3)),
                                })
                              }
                            >
                              <Plus className="size-4" />
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              placeholder="0"
                              value={l.discount_value}
                              aria-label="Line discount"
                              onChange={(e) =>
                                updateLine(l.product.id, {
                                  discount_value: e.target.value,
                                })
                              }
                              className="w-16 rounded-md border border-slate-300 px-1.5 py-1 text-right"
                            />
                            <button
                              type="button"
                              title="Switch between amount and percent"
                              onClick={() =>
                                updateLine(l.product.id, {
                                  discount_type: l.discount_type === 'amount' ? 'percent' : 'amount',
                                })
                              }
                              className="rounded-md bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600"
                            >
                              {l.discount_type === 'percent' ? '%' : (settings?.currency.symbol ?? '৳')}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-right font-semibold tabular-nums">
                          {money(gross - Math.min(gross, disc))}
                          {disc > 0 && <p className="text-xs font-normal text-slate-400 line-through">{money(gross)}</p>}
                        </td>
                        <td className="pr-3">
                          <button
                            type="button"
                            aria-label={`Remove ${l.product.name}`}
                            onClick={() => setLines((ls) => ls.filter((x) => x.product.id !== l.product.id))}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* Right: customer, totals, pay */}
        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          <div className="rounded-xl border border-slate-200 bg-card p-4">
            {customer ? (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <div className="flex size-10 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                    <UserRound className="size-5" />
                  </div>
                  <div>
                    <p className="font-medium text-slate-900">{customer.name}</p>
                    <p className="text-xs text-slate-500">
                      {customer.phone}
                      {Number(customer.due) > 0 && <span className="ml-1 text-brand-700">· owes {money(customer.due)}</span>}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCustomer(null)}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100"
                  aria-label="Remove customer"
                >
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setCustomerOpen(true)} className="flex w-full items-center gap-3 text-left">
                <div className="flex size-10 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                  <UserRound className="size-5" />
                </div>
                <div>
                  <p className="font-medium text-slate-700">Walk-in customer</p>
                  <p className="text-xs text-brand-700">Add customer (F9)</p>
                </div>
              </button>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-card p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Items</span>
              <span>
                {lines.length} lines · {qty(lines.reduce((s, l) => s + Number(l.quantity || 0), 0))} units
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Subtotal</span>
              <span>{money(totals?.subtotal ?? local.subtotal)}</span>
            </div>
            <button type="button" onClick={() => setDiscountOpen(true)} className="flex w-full justify-between text-left hover:text-brand-700">
              <span className="flex items-center gap-1 text-slate-500">
                <Percent className="size-3.5" /> Discount (F8)
              </span>
              <span className={clsx(overLimit && 'font-semibold text-red-600')}>
                −{money(totals ? Number(totals.item_discount) + Number(totals.bill_discount) : local.discount)}
              </span>
            </button>
            {cartError && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{cartError}</p>}
            {overLimit && (
              <p className="text-xs text-red-600">Over your discount limit of {boot?.pos.max_discount_percent}%. A manager must complete this sale.</p>
            )}
            <div className="flex items-center gap-2">
              <TicketPercent className="size-4 text-slate-400" />
              {promo ? (
                <div className="flex flex-1 items-center justify-between">
                  <Badge tone="green">{promo}</Badge>
                  <span className="flex items-center gap-2">
                    −{money(totals?.promo_discount ?? 0)}
                    <button
                      type="button"
                      aria-label="Remove promo"
                      onClick={() => {
                        setPromo('')
                        setPromoInput('')
                      }}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                </div>
              ) : (
                <form
                  className="flex flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (promoInput.trim()) setPromo(promoInput.trim().toUpperCase())
                  }}
                >
                  <input
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                    placeholder="Promo code"
                    aria-label="Promo code"
                    className="min-w-0 flex-1 rounded-md border border-slate-300 px-2 py-1 text-sm uppercase"
                  />
                  <Button size="sm" variant="secondary" type="submit" disabled={!lines.length}>
                    Apply
                  </Button>
                </form>
              )}
            </div>
            {Number(totals?.vat_total ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">VAT</span>
                <span>{money(totals!.vat_total)}</span>
              </div>
            )}
            {Number(totals?.rounding ?? 0) !== 0 && (
              <div className="flex justify-between">
                <span className="text-slate-500">Rounding</span>
                <span>{money(totals!.rounding)}</span>
              </div>
            )}
            <div className="flex items-end justify-between border-t border-slate-100 pt-3">
              <span className="text-base font-medium text-slate-700">Total</span>
              <span className="text-3xl font-bold text-slate-900 tabular-nums">
                {preview.isFetching && <Loader2 className="mr-2 inline size-4 animate-spin text-slate-300" />}
                {money(total)}
              </span>
            </div>
          </div>

          <div className="mt-auto grid grid-cols-2 gap-2">
            <Button variant="secondary" icon={<CirclePause className="size-4" />} onClick={hold} disabled={!lines.length}>
              Hold (F4)
            </Button>
            <Button variant="secondary" icon={<Trash2 className="size-4" />} onClick={() => setClearing(true)} disabled={!lines.length}>
              Clear (Esc)
            </Button>
            <Button
              className="col-span-2 py-4 text-base"
              icon={<Banknote className="size-5" />}
              disabled={!lines.length || mustOpenShift || !!cartError || (overLimit && !boot?.can_discount_over_limit)}
              onClick={() => setPaying(true)}
            >
              Take payment (F2)
            </Button>
          </div>
        </aside>
      </div>

      {paying && (
        <PaymentDialog
          total={total}
          totalReady={!!totals && !preview.isFetching}
          methods={methods}
          customer={customer}
          allowDue={boot?.pos.allow_due_sale ?? true}
          body={cartBody}
          onClose={() => {
            setPaying(false)
            focusScan()
          }}
          onDone={(inv, hadCash) => {
            setPaying(false)
            onSold(inv, hadCash)
          }}
          onPickCustomer={() => setCustomerOpen(true)}
        />
      )}

      <Modal
        open={discountOpen}
        title="Discount on the whole bill"
        description={
          boot && !boot.can_discount_over_limit ? `Your limit: ${boot.pos.max_discount_percent}% of the bill (including line discounts).` : undefined
        }
        onClose={() => {
          setDiscountOpen(false)
          focusScan()
        }}
        onSubmit={() => {
          setDiscountOpen(false)
          focusScan()
        }}
        footer={<Button type="submit">Done</Button>}
      >
        <div className="grid grid-cols-2 gap-2">
          {(['amount', 'percent'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setBillDiscount({ ...billDiscount, type: t })}
              className={clsx(
                'rounded-xl px-4 py-3 text-sm font-medium ring-1',
                billDiscount.type === t ? 'bg-brand-50 text-brand-800 ring-brand-300' : 'text-slate-600 ring-slate-200',
              )}
            >
              {t === 'amount' ? `Amount (${settings?.currency.symbol ?? '৳'})` : 'Percent (%)'}
            </button>
          ))}
        </div>
        <input
          type="number"
          min="0"
          step="any"
          autoFocus
          value={billDiscount.value}
          aria-label="Discount"
          onChange={(e) => setBillDiscount({ ...billDiscount, value: e.target.value })}
          className="w-full rounded-xl border border-slate-300 px-4 py-3 text-2xl"
          placeholder="0"
        />
        <div className="flex flex-wrap gap-2">
          {[5, 10, 15].map((p) => (
            <Button key={p} size="sm" variant="secondary" onClick={() => setBillDiscount({ type: 'percent', value: String(p) })}>
              {p}%
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={() => setBillDiscount({ type: 'amount', value: '' })}>
            No discount
          </Button>
        </div>
      </Modal>

      {customerOpen && (
        <CustomerPicker
          onClose={() => {
            setCustomerOpen(false)
            focusScan()
          }}
          onPick={(c) => {
            setCustomer(c)
            setCustomerOpen(false)
            focusScan()
          }}
          onAdd={() => {
            setCustomerOpen(false)
            setAddCustomer(true)
          }}
        />
      )}
      <CustomerForm
        open={addCustomer}
        customer={null}
        onClose={() => {
          setAddCustomer(false)
          focusScan()
        }}
        onSaved={(c) => setCustomer(c)}
      />

      <Modal
        open={heldOpen}
        title="Held bills"
        description="Bills put aside to serve someone else. Saved on this computer."
        onClose={() => {
          setHeldOpen(false)
          focusScan()
        }}
      >
        {held.length === 0 ? (
          <p className="text-sm text-slate-500">No bills on hold.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {held.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-3 py-3">
                <div className="text-sm">
                  <p className="font-medium text-slate-900">
                    {b.customer?.name ?? 'Walk-in'} · {b.lines.length} items
                  </p>
                  <p className="text-xs text-slate-500">
                    {date(b.at, true)} ·{' '}
                    {b.lines
                      .slice(0, 3)
                      .map((l) => l.product.name)
                      .join(', ')}
                    {b.lines.length > 3 ? '…' : ''}
                  </p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" onClick={() => resume(b)}>
                    Resume
                  </Button>
                  <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setHeld((h) => h.filter((x) => x.id !== b.id))}>
                    Delete
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Modal>

      <ConfirmDialog
        open={clearing}
        title="Clear this bill?"
        message="All items in the cart will be removed."
        confirmLabel="Yes, clear"
        onClose={() => {
          setClearing(false)
          focusScan()
        }}
        onConfirm={() => {
          setClearing(false)
          reset()
        }}
      />
      <OpenShiftModal
        open={shiftOpen}
        onClose={() => {
          setShiftOpen(false)
          focusScan()
        }}
      />
      {closingShift && (
        <CloseShiftModal
          shift={closingShift}
          onClose={() => {
            setClosingShift(null)
            focusScan()
          }}
        />
      )}
    </div>
  )
}

function CustomerPicker({ onClose, onPick, onAdd }: { onClose: () => void; onPick: (c: HeldBill['customer']) => void; onAdd: () => void }) {
  const [term, setTerm] = useState('')
  const { money } = useFormat()
  const can = useCan()
  const { data, isFetching } = useQuery({
    queryKey: ['customers', 'pos', term],
    queryFn: async () =>
      (
        await api.get<{ data: Customer[] }>('customers', {
          params: { all: 1, search: term },
        })
      ).data.data,
  })
  return (
    <Modal open title="Choose customer" onClose={onClose}>
      <input
        autoFocus
        value={term}
        onChange={(e) => setTerm(e.target.value)}
        placeholder="Name or phone"
        aria-label="Search customer"
        className="w-full rounded-xl border border-slate-300 px-4 py-3"
      />
      <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {isFetching && !data && <p className="py-4 text-sm text-slate-500">Searching…</p>}
        {data?.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c)} className="flex w-full items-center justify-between px-2 py-3 text-left hover:bg-slate-50">
            <span>
              <span className="block font-medium text-slate-900">{c.name}</span>
              <span className="text-xs text-slate-500">{c.phone}</span>
            </span>
            {Number(c.due) > 0 && <span className="text-sm text-brand-700">owes {money(c.due)}</span>}
          </button>
        ))}
        {data?.length === 0 && <p className="py-4 text-sm text-slate-500">No customer found.</p>}
      </div>
      {can('customers.create') && (
        <Button variant="secondary" icon={<UserPlus className="size-4" />} onClick={onAdd}>
          New customer
        </Button>
      )}
    </Modal>
  )
}

interface PayRow {
  method: string
  amount: string
  transaction_ref: string
}

/** PAY-01..05: split payment, change from cash, transaction IDs, due for a known customer. */
function PaymentDialog({
  total,
  totalReady,
  methods,
  customer,
  allowDue,
  body,
  onClose,
  onDone,
  onPickCustomer,
}: {
  total: number
  totalReady: boolean
  methods: PaymentMethod[]
  customer: HeldBill['customer']
  allowDue: boolean
  body: object
  onClose: () => void
  onDone: (inv: Invoice, hadCash: boolean) => void
  onPickCustomer: () => void
}) {
  const { money } = useFormat()
  const [rows, setRows] = useState<PayRow[]>([
    {
      method: methods[0]?.key ?? 'cash',
      amount: String(total),
      transaction_ref: '',
    },
  ])
  const [touched, setTouched] = useState(false)
  // Until the cashier edits, the first row follows the latest total.
  const effective = touched ? rows : [{ ...rows[0], amount: String(total) }, ...rows.slice(1)]
  const paid = effective.reduce((s, r) => s + Number(r.amount || 0), 0)
  const cash = effective.filter((r) => r.method === 'cash').reduce((s, r) => s + Number(r.amount || 0), 0)
  const change = Math.max(0, round(paid - total))
  const due = Math.max(0, round(total - paid))
  const changeTooBig = change > cash + 0.001

  const setRow = (i: number, patch: Partial<PayRow>) => {
    setTouched(true)
    setRows(effective.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  }

  const complete = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ message: string; data: Invoice }>('sales', {
          ...body,
          payments: effective.filter((r) => Number(r.amount) > 0).map((r) => ({ ...r, transaction_ref: r.transaction_ref || null })),
        })
      ).data,
    onSuccess: (res) => {
      toast.success(res.message)
      onDone(res.data, cash > 0)
    },
    onError: (e) => {
      beep()
      toast.error(errorMessage(e))
    },
  })
  const missingRef = effective.some((r) => Number(r.amount) > 0 && methods.find((m) => m.key === r.method)?.needs_reference && !r.transaction_ref.trim())
  const quick = [...new Set([Math.ceil(total), Math.ceil(total / 100) * 100, Math.ceil(total / 500) * 500, Math.ceil(total / 1000) * 1000])]
    .filter((v) => v >= total)
    .slice(0, 4)

  return (
    <Modal
      open
      size="lg"
      title="Take payment"
      onClose={onClose}
      onSubmit={() => !complete.isPending && complete.mutate()}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Back (Esc)
          </Button>
          <Button type="submit" loading={complete.isPending} disabled={!totalReady || changeTooBig || (due > 0 && (!allowDue || !customer))}>
            Complete sale (Enter)
          </Button>
        </>
      }
    >
      <div className="rounded-xl bg-gradient-to-br from-brand-600 to-brand-400 p-5 text-ink">
        <p className="text-sm font-medium text-ink/70">Amount to pay</p>
        <p className="text-4xl font-bold tabular-nums">{money(total)}</p>
      </div>
      <div className="space-y-3">
        {effective.map((r, i) => {
          const m = methods.find((x) => x.key === r.method)
          return (
            <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
              <label className="text-xs text-slate-500">
                Method
                <div className="mt-1">
                  <Select value={r.method} onChange={(e) => setRow(i, { method: e.target.value })} aria-label="Paid by" className="h-11 text-slate-900">
                    {methods.map((x) => (
                      <option key={x.key} value={x.key}>
                        {x.label}
                      </option>
                    ))}
                  </Select>
                </div>
              </label>
              <label className="text-xs text-slate-500">
                {r.method === 'cash' ? 'Cash received' : 'Amount'}
                <input
                  type="number"
                  min="0"
                  step="any"
                  autoFocus={i === 0}
                  value={r.amount}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setRow(i, { amount: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-lg font-semibold"
                />
              </label>
              {effective.length > 1 ? (
                <button
                  type="button"
                  aria-label="Remove payment"
                  onClick={() => {
                    setTouched(true)
                    setRows(effective.filter((_, j) => j !== i))
                  }}
                  className="mb-1 rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <X className="size-5" />
                </button>
              ) : (
                <span />
              )}
              {m?.needs_reference && (
                <input
                  value={r.transaction_ref}
                  onChange={(e) => setRow(i, { transaction_ref: e.target.value })}
                  placeholder={`${m.label} transaction ID`}
                  aria-label="Transaction ID"
                  className="col-span-2 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              )}
            </div>
          )
        })}
        <div className="flex flex-wrap gap-2">
          {quick.map((v) => (
            <Button
              key={v}
              size="sm"
              variant="secondary"
              onClick={() => {
                setTouched(true)
                setRows([{ method: 'cash', amount: String(v), transaction_ref: '' }])
              }}
            >
              {money(v)} cash
            </Button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            icon={<Plus className="size-4" />}
            onClick={() => {
              setTouched(true)
              setRows([
                ...effective,
                {
                  method: methods.find((x) => x.key !== 'cash')?.key ?? 'cash',
                  amount: String(due || ''),
                  transaction_ref: '',
                },
              ])
            }}
          >
            Split payment
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className={clsx('rounded-xl p-4', change > 0 ? 'bg-brand-50' : 'bg-slate-50')}>
          <p className="text-sm text-slate-500">Change to give back</p>
          <p className="text-2xl font-bold text-brand-700 tabular-nums">{money(change)}</p>
        </div>
        <div className={clsx('rounded-xl p-4', due > 0 ? 'bg-brand-50' : 'bg-slate-50')}>
          <p className="text-sm text-slate-500">Unpaid (due)</p>
          <p className="text-2xl font-bold text-brand-700 tabular-nums">{money(due)}</p>
        </div>
      </div>
      {changeTooBig && <p className="text-sm text-red-600">Card and mobile payments cannot be more than the bill. Only cash gives change.</p>}
      {missingRef && <p className="text-sm text-brand-700">Tip: write the transaction ID so it can be checked later.</p>}
      {due > 0 && !allowDue && <p className="text-sm text-red-600">Selling on due is turned off. Take the full amount.</p>}
      {due > 0 && allowDue && !customer && (
        <p className="text-sm text-brand-800">
          {money(due)} unpaid. Choose the customer to sell on due.{' '}
          <button type="button" className="font-medium text-brand-700 underline" onClick={onPickCustomer}>
            Choose customer
          </button>
        </p>
      )}
      {due > 0 && customer && (
        <p className="text-sm text-slate-600">
          {money(due)} will be added to {customer.name}'s due.
        </p>
      )}
    </Modal>
  )
}
