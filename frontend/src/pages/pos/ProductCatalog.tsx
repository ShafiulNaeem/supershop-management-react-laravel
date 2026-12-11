import { keepPreviousData, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ChevronDown, ChevronUp, LayoutGrid, Loader2, Package } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageButtons } from '@/components/DataTable'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import type { PosProduct } from '@/lib/types'

export interface PosCategory {
  id: number
  name: string
  image_url: string | null
  products_count: number
  subcategories: { id: number; name: string; products_count: number }[]
}

const PER_PAGE = 24

/** A product's picture, or a package icon when it has none. */
export function ProductThumb({ product, className }: { product: Pick<PosProduct, 'name' | 'image_url'>; className?: string }) {
  return (
    <span className={clsx('flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50', className)}>
      {product.image_url ? (
        <img src={product.image_url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <Package className="size-1/2 text-slate-300" aria-hidden />
      )}
    </span>
  )
}

/** The typed search, once typing pauses. Scanner bursts (long digit runs) are not searched here. */
function useSearchTerm(raw: string): string {
  const term = raw.trim()
  const wanted = term.length >= 2 && !/^\d{6,}$/.test(term) ? term : ''
  const [settled, setSettled] = useState(wanted)
  useEffect(() => {
    const t = setTimeout(() => setSettled(wanted), 250)
    return () => clearTimeout(t)
  }, [wanted])
  return wanted === '' ? '' : settled
}

/**
 * The POS product grid: tap a card to add it to the bill. Category and subcategory chips filter it, and what is
 * typed in the scan box searches it (name, code, category or subcategory). It can be folded away so the bill
 * gets the room.
 */
export function ProductCatalog({
  categories,
  search: rawSearch,
  open,
  onToggle,
  onPick,
}: {
  categories: PosCategory[]
  search: string
  open: boolean
  onToggle: () => void
  onPick: (p: PosProduct) => void
}) {
  const { money, qty } = useFormat()
  const search = useSearchTerm(rawSearch)
  const [category, setCategory] = useState<number | null>(null)
  const [sub, setSub] = useState<number | null>(null)
  // The page belongs to one set of filters: changing any of them starts again at page 1.
  const filterKey = `${category}|${sub}|${search}`
  const [paging, setPaging] = useState({ key: filterKey, page: 1 })
  const page = paging.key === filterKey ? paging.page : 1
  const setPage = (n: number) => setPaging({ key: filterKey, page: n })

  const pickCategory = (id: number | null) => {
    setCategory(id)
    setSub(null)
  }
  const current = categories.find((c) => c.id === category)
  const subcategories = current?.subcategories ?? []

  const list = useQuery({
    queryKey: ['pos', 'catalog', category, sub, search, page],
    queryFn: async () =>
      (
        await api.get<{ data: PosProduct[]; meta: { current_page: number; last_page: number; total: number } }>('pos/catalog', {
          params: { category_id: category ?? undefined, subcategory_id: sub ?? undefined, q: search || undefined, page, per_page: PER_PAGE },
        })
      ).data,
    placeholderData: keepPreviousData,
    enabled: open,
  })
  const products = list.data?.data ?? []
  const meta = list.data?.meta

  const chip = (active: boolean, small = false) =>
    clsx(
      'shrink-0 rounded-lg border font-medium transition-colors',
      small ? 'px-2 py-0.5 text-[10.5px]' : 'px-2.5 py-1 text-[11px]',
      active ? 'border-brand-500/35 bg-brand-500/10 text-brand-500' : 'border-slate-200 text-slate-500 hover:border-brand-500/35 hover:text-slate-900',
    )

  return (
    <div className="border-b border-slate-100">
      <div className="flex items-center gap-2 px-3 py-2">
        <LayoutGrid className="size-4 shrink-0 text-brand-500" aria-hidden />
        <span className="shrink-0 text-xs font-semibold text-slate-900">Products</span>
        {open && (
          <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5" role="group" aria-label="Filter by category">
            <button type="button" className={chip(category === null)} onClick={() => pickCategory(null)}>
              All
            </button>
            {categories.map((c) => (
              <button key={c.id} type="button" className={chip(category === c.id)} onClick={() => pickCategory(c.id)}>
                {c.name} <span className="opacity-60">{c.products_count}</span>
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="ml-auto flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] text-slate-500 hover:border-brand-500/35 hover:text-slate-900"
        >
          {open ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          {open ? 'Hide' : 'Show products'}
        </button>
      </div>

      {open && subcategories.length > 0 && (
        <div className="-mt-1 flex gap-1.5 overflow-x-auto px-3 pb-2" role="group" aria-label="Filter by subcategory">
          <span className="shrink-0 self-center text-[10.5px] text-slate-500">{current?.name} ›</span>
          <button type="button" className={chip(sub === null, true)} onClick={() => setSub(null)}>
            All
          </button>
          {subcategories.map((s) => (
            <button key={s.id} type="button" className={chip(sub === s.id, true)} onClick={() => setSub(s.id)}>
              {s.name} <span className="opacity-60">{s.products_count}</span>
            </button>
          ))}
        </div>
      )}

      {open && search && (
        <p className="px-3 pb-2 text-[11px] text-slate-500">
          Matches for <b className="font-semibold text-slate-900">“{search}”</b>
          {category !== null && ` in ${current?.name ?? 'this category'}`} · by name, code, category or subcategory
        </p>
      )}

      {open && (
        <div key={`${filterKey}-${page}`} className={clsx('max-h-[34vh] overflow-y-auto px-3 pb-3 transition-opacity', list.isPlaceholderData && 'opacity-60')}>
          {list.isPending ? (
            <div className="flex justify-center py-8">
              <Loader2 className="size-5 animate-spin text-slate-400" />
            </div>
          ) : list.isError ? (
            <p className="py-6 text-center text-xs text-red-600">Couldn't load products.</p>
          ) : products.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">{search ? `Nothing matches “${search}”.` : 'No products here.'}</p>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-2">
              {products.map((p) => {
                const left = Number(p.sellable_qty)
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onPick(p)}
                    title={[p.name, p.sku, [p.category, p.subcategory].filter(Boolean).join(' › ')].filter(Boolean).join(' · ')}
                    className={clsx(
                      'group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-card text-left transition-colors hover:border-brand-500/50 hover:bg-brand-500/[0.065]',
                      left <= 0 && 'opacity-60',
                    )}
                  >
                    <ProductThumb product={p} className="aspect-[4/3] w-full rounded-none border-0 border-b" />
                    <span className="flex flex-1 flex-col gap-0.5 p-2">
                      <span className="line-clamp-2 text-[11.5px] leading-tight font-medium text-slate-900">{p.name}</span>
                      <span className="mt-auto text-[12.5px] font-semibold text-brand-700">{money(p.sale_price)}</span>
                      <span className={clsx('text-[10px]', left > 0 ? 'text-slate-500' : 'text-red-600')}>
                        {left > 0 ? `${qty(p.sellable_qty)} ${p.unit ?? ''} left` : 'Out of stock'}
                      </span>
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {open && meta && meta.last_page > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-3 py-2 text-[11px] text-slate-500">
          <span>
            {(meta.current_page - 1) * PER_PAGE + 1}–{Math.min(meta.current_page * PER_PAGE, meta.total)} of{' '}
            <b className="font-semibold text-slate-900">{meta.total}</b> products
          </span>
          <PageButtons page={meta.current_page} last={meta.last_page} onPage={setPage} />
        </div>
      )}
    </div>
  )
}
