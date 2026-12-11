import { useQuery } from '@tanstack/react-query'
import { Loader2, ScanBarcode, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api, errorMessage } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { Product } from '@/lib/types'
import { toast } from '@/stores/toast'

/**
 * Find a product by typing its name or SKU, or by scanning its barcode (Enter).
 * Used by purchase, waste, stock correction and promo screens.
 */
export function ProductPicker({
  onPick,
  placeholder = 'Scan a barcode or type a product name',
  autoFocus,
  activeOnly = true,
}: {
  onPick: (p: Product, scanQuantity?: string) => void
  placeholder?: string
  autoFocus?: boolean
  activeOnly?: boolean
}) {
  const [term, setTerm] = useState('')
  const [debounced, setDebounced] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const { money, qty } = useFormat()

  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 250)
    return () => clearTimeout(t)
  }, [term])

  useEffect(() => {
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const { data, isFetching } = useQuery({
    queryKey: ['products', 'picker', debounced, activeOnly],
    queryFn: async () =>
      (await api.get<{ data: Product[] }>('products', { params: { search: debounced, per_page: 10, ...(activeOnly ? { is_active: 1 } : {}) } })).data.data,
    enabled: debounced.length > 0,
  })
  const results = data ?? []

  const pick = (p: Product, scanQuantity?: string) => {
    onPick(p, scanQuantity)
    setTerm('')
    setDebounced('')
    setOpen(false)
    setHighlight(0)
  }

  const onEnter = async () => {
    const code = term.trim()
    if (!code) return
    if (open && results[highlight] && debounced === code) return pick(results[highlight])
    // A scanner types the code then Enter: try it as a barcode first.
    try {
      const res = await api.get<{ data: Product & { scan_quantity?: string } }>(`products/barcode/${encodeURIComponent(code)}`)
      pick(res.data.data, res.data.data.scan_quantity)
    } catch (e) {
      if (results.length === 1) pick(results[0])
      else if (results.length === 0) toast.error(errorMessage(e))
      else setOpen(true)
    }
  }

  return (
    <div className="relative" ref={box}>
      <ScanBarcode className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
      <input
        value={term}
        autoFocus={autoFocus}
        onChange={(e) => {
          setTerm(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            onEnter()
          } else if (e.key === 'ArrowDown') {
            e.preventDefault()
            setHighlight((h) => Math.min(h + 1, results.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHighlight((h) => Math.max(h - 1, 0))
          } else if (e.key === 'Escape') setOpen(false)
        }}
        placeholder={placeholder}
        aria-label="Find product"
        className="w-full rounded-lg border border-slate-300 bg-card py-2.5 pr-9 pl-10 text-sm shadow-sm focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
      />
      {isFetching ? (
        <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-slate-400" />
      ) : (
        <Search className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-300" />
      )}
      {open && debounced && (
        <div className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-slate-200 bg-card shadow-lg">
          {results.length === 0 && !isFetching ? (
            <p className="px-4 py-3 text-sm text-slate-500">No product matches “{debounced}”.</p>
          ) : (
            results.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(p)}
                className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left ${i === highlight ? 'bg-brand-50' : ''}`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-800">{p.name}</span>
                  <span className="block text-xs text-slate-500">
                    {p.sku} · {p.barcode}
                  </span>
                </span>
                <span className="shrink-0 text-right text-xs text-slate-500">
                  <span className="block font-medium text-slate-700">{money(p.sale_price)}</span>
                  Stock {qty(p.stock_qty)} {p.unit?.short_name}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
