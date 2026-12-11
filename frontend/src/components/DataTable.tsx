import { keepPreviousData, useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Loader2, Search, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { api, errorMessage } from '@/lib/api'
import { Select } from '@/components/ui/Select'
import { useListParams } from '@/lib/listParams'
import type { Paginated } from '@/lib/types'
import { useCan } from '@/stores/auth'
import { Button } from './ui/Button'
import { ExportMenu } from './ExportMenu'

export interface Column<T> {
  header: string
  render: (row: T) => ReactNode
  sortKey?: string
  className?: string
  /** Words for the Sort menu, e.g. ['Oldest first', 'Newest first']. Guessed from the column when left out. */
  sortLabels?: [string, string]
}

/** Plain words for each sort direction: dates read old/new, names A–Z, numbers low/high. */
function sortWords<T>(c: Column<T>): [string, string] {
  if (c.sortLabels) return c.sortLabels
  const k = `${c.sortKey} ${c.header}`.toLowerCase()
  if (/date|_at\b|when|expir|time/.test(k)) return ['oldest first', 'newest first']
  if (/name|product|customer|supplier|code|reference|invoice|bill|sku|title|category/.test(k)) return ['A to Z', 'Z to A']
  return ['lowest first', 'highest first']
}

/** Page numbers to show: always the first and last, two around the current one, gaps as '…'. */
function pageList(current: number, last: number): (number | '…')[] {
  const want = new Set([1, last, current - 1, current, current + 1].filter((n) => n >= 1 && n <= last))
  if (current <= 3) [2, 3].forEach((n) => n <= last && want.add(n))
  if (current >= last - 2) [last - 1, last - 2].forEach((n) => n >= 1 && want.add(n))
  const sorted = [...want].sort((a, b) => a - b)
  const out: (number | '…')[] = []
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('…')
    out.push(n)
  })
  return out
}

const pageBtn = 'grid h-7 min-w-7 place-items-center rounded-lg px-1.5 text-[11px] font-semibold transition-colors [&_svg]:size-3.5'
const pageIdle = 'border border-slate-200 bg-raised text-slate-900 hover:border-brand-500 hover:text-brand-500'

/** Previous, numbered pages (with … gaps) and next: the one pager every list uses. */
export function PageButtons({ page, last, onPage }: { page: number; last: number; onPage: (page: number) => void }) {
  return (
    <nav className="flex items-center gap-1" aria-label="Pages">
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className={clsx(pageBtn, pageIdle, 'disabled:pointer-events-none disabled:opacity-40')}
      >
        <ChevronLeft />
      </button>
      {pageList(page, last).map((n, i) =>
        n === '…' ? (
          <span key={`gap${i}`} className="w-6 text-center text-slate-400">
            …
          </span>
        ) : (
          <button
            key={n}
            type="button"
            aria-current={n === page ? 'page' : undefined}
            onClick={() => onPage(n)}
            className={clsx(pageBtn, n === page ? 'bg-gradient-to-br from-brand-500 to-brand-400 text-ink shadow-[0_5px_15px_rgba(195,153,107,0.2)]' : pageIdle)}
          >
            {n}
          </button>
        ),
      )}
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= last}
        onClick={() => onPage(page + 1)}
        className={clsx(pageBtn, pageIdle, 'disabled:pointer-events-none disabled:opacity-40')}
      >
        <ChevronRight />
      </button>
    </nav>
  )
}

interface DataTableProps<T> {
  endpoint: string
  exportPermission?: string
  columns: Column<T>[]
  searchPlaceholder: string
  filters?: ReactNode
  rowActions?: (row: T) => ReactNode
  empty: ReactNode
  /** Shown when a search or filter matches nothing (different from "no records yet"). */
  noun: string
  /** Extra buttons next to Download (e.g. Import). */
  actions?: ReactNode
  /** Clicking a row (e.g. open details). */
  onRowClick?: (row: T) => void
  /** Totals for the whole filtered list, shown above the table. */
  summary?: (summary: Record<string, string | number | null>) => ReactNode
  /** Fixed query params (e.g. a tab) sent with the list and the export. */
  baseParams?: Record<string, string>
  /** Where downloads come from, when not `<endpoint>/export`. */
  exportPath?: string
}

export function DataTable<T extends { id: number }>({
  endpoint,
  exportPermission,
  columns,
  searchPlaceholder,
  filters,
  rowActions,
  empty,
  noun,
  actions,
  onRowClick,
  summary,
  baseParams,
  exportPath,
}: DataTableProps<T>) {
  const { params, get, set } = useListParams()
  const can = useCan()
  const [search, setSearch] = useState(get('search'))

  // CMN-01: search 300 ms after typing stops.
  const current = get('search')
  useEffect(() => {
    if (search === current) return
    const t = setTimeout(() => set({ search }), 300)
    return () => clearTimeout(t)
  }, [search, current, set])

  const query = { ...baseParams, ...Object.fromEntries(params.entries()) }
  const { data, isLoading, isFetching, isError, error } = useQuery({
    queryKey: [endpoint, query],
    queryFn: async () => (await api.get<Paginated<T>>(endpoint, { params: query })).data,
    placeholderData: keepPreviousData,
  })

  const meta = data?.meta ?? data
  const rows = data?.data ?? []
  const sort = get('sort')
  const filtered = [...params.keys()].some((k) => !['page', 'per_page', 'sort', 'tab'].includes(k))

  const toggleSort = (key: string) => set({ sort: sort === key ? `-${key}` : key })
  const sortable = columns.filter((c) => c.sortKey)
  const sortOptions = [
    { value: '', label: 'Default order' },
    ...sortable.flatMap((c) => {
      const [asc, desc] = sortWords(c)
      return [
        { value: c.sortKey!, label: `${c.header}, ${asc}` },
        { value: `-${c.sortKey}`, label: `${c.header}, ${desc}` },
      ]
    }),
  ]
  const from = Number(meta?.from ?? 1)

  return (
    <>
    {summary && data?.summary && <div className="mb-4">{summary(data.summary)}</div>}
    {/* HMS: controls on the page, the table in its own box. */}
    <div>
      <div className="mb-3 space-y-2.5">
        {/* Row 1: search on the left, actions on the right */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label="Search"
              title={searchPlaceholder}
              className="h-9 w-full rounded-lg border border-slate-300 bg-field pr-9 pl-9 text-[12.5px] text-slate-900 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] placeholder:text-slate-500 focus:border-brand-500 focus:ring-[3px] focus:ring-brand-500/10 focus:outline-none"
            />
            {isFetching && !isLoading ? (
              <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-slate-400" />
            ) : (
              search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              )
            )}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {filtered && (
              <Button
                variant="secondary"
                icon={<X className="size-4" />}
                onClick={() => {
                  setSearch('')
                  set(Object.fromEntries([...params.keys()].map((k) => [k, ''])))
                }}
              >
                Clear filters
              </Button>
            )}
            {actions}
            {exportPermission && can(exportPermission) && <ExportMenu path={exportPath ?? `${endpoint}/export`} params={query} />}
          </div>
        </div>
        {/* Row 2: filters, all the same height */}
        {(filters || sortable.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {filters}
            {sortable.length > 0 && (
              <div className={clsx('flex items-center gap-2', filters && 'sm:ml-auto')}>
                <span className="text-[11px] whitespace-nowrap text-slate-500">Sort by:</span>
                <div className="w-auto max-w-72 min-w-44">
                <Select
                  value={sort}
                  onChange={(e) => set({ sort: e.target.value })}
                  aria-label="Sort the list"
                  options={sortOptions}
                  className={sort ? 'border-brand-500! text-brand-500' : undefined}
                />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* HMS .tw: the table sits in its own box with the gold line. */}
      <div className="overflow-hidden rounded-[14px] border border-slate-200 bg-page/20 shadow-[inset_0_1px_0_rgba(255,255,255,0.025)]">
      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-5 animate-spin" /> Loading…
        </div>
      ) : isError ? (
        <div className="py-16 text-center text-sm text-red-600">{errorMessage(error)}</div>
      ) : rows.length === 0 ? (
        filtered ? (
          <div className="py-16 text-center">
            <p className="font-medium text-slate-900">No {noun} match your search.</p>
            <p className="mt-1 text-sm text-slate-500">Try other words, or press Clear filters to see everything.</p>
          </div>
        ) : (
          empty
        )
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="text-left">
                <th className="w-12 bg-slate-100 px-3 py-[11px] text-[10.5px] font-semibold tracking-[0.4px] whitespace-nowrap text-brand-700 uppercase text-right">#</th>
                {columns.map((c) => (
                  <th
                    key={c.header}
                    className={clsx('bg-slate-100 px-3 py-[11px] text-[10.5px] font-semibold tracking-[0.4px] whitespace-nowrap text-brand-700 uppercase', c.className)}
                  >
                    {c.sortKey ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.sortKey!)}
                        className={clsx('group inline-flex items-center gap-1 tracking-[0.4px] uppercase hover:text-brand-400', sort.replace(/^-/, '') === c.sortKey && 'text-brand-400')}
                      >
                        {c.header}
                        {sort === c.sortKey ? (
                          <ArrowUp className="size-3.5" />
                        ) : sort === `-${c.sortKey}` ? (
                          <ArrowDown className="size-3.5" />
                        ) : (
                          <ChevronsUpDown className="size-3 opacity-50 group-hover:opacity-100" />
                        )}
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
                {rowActions && <th className="bg-slate-100 px-3 py-[11px] text-[10.5px] font-semibold tracking-[0.4px] whitespace-nowrap text-brand-700 uppercase text-right">Actions</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr
                  key={row.id}
                  className={clsx('transition-colors even:[&>td]:bg-white/[0.012] hover:[&>td]:bg-brand-500/[0.065] [&>td]:border-t [&>td]:border-[rgba(201,168,76,0.1)]', onRowClick && 'cursor-pointer')}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                >
                  <td className="px-3 py-2.5 text-right text-[11px] text-slate-500 tabular-nums">{from + i}</td>
                  {columns.map((c) => (
                    <td key={c.header} className={clsx('px-3 py-2.5 align-middle text-slate-900', c.className)}>
                      {c.render(row)}
                    </td>
                  ))}
                  {rowActions && (
                    <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end gap-1">{rowActions(row)}</div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {meta && rows.length > 0 && (() => {
        const page = Number(meta.current_page ?? 1)
        const last = Number(meta.last_page ?? 1)
        return (
          <div className="mt-3 flex flex-col items-center justify-between gap-3 text-[11px] text-slate-500 sm:flex-row">
            <div className="flex items-center gap-2">
              <span>Show</span>
              <div className="w-16">
                <Select
                  value={get('per_page') || '25'}
                  onChange={(e) => set({ per_page: e.target.value })}
                  aria-label="Rows per page"
                  searchable={false}
                  className="h-7! text-[11px]!"
                >
                  {[10, 25, 50, 100].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              </div>
              <span>
                {meta.from}–{meta.to} of <b className="font-semibold text-slate-900">{meta.total}</b> results
              </span>
            </div>
            <PageButtons page={page} last={last} onPage={(n) => set({ page: String(n) })} />
          </div>
        )
      })()}
    </div>
    </>
  )
}

/** A compact select for the filter bar; writes straight to the URL. Active filters show in the accent colour. */
export function FilterSelect({ param, label, options }: { param: string; label: string; options: { value: string; label: string }[] }) {
  const { get, set } = useListParams()
  const on = !!get(param)
  return (
    <div className="w-auto max-w-60 min-w-40">
      <Select
        value={get(param)}
        onChange={(e) => set({ [param]: e.target.value })}
        aria-label={label}
        options={[{ value: '', label }, ...options]}
        className={on ? 'border-brand-500! text-brand-500' : undefined}
      />
    </div>
  )
}

/** From/to dates for the filter bar (CMN-02) in one box; empty means no limit. */
export function DateRangeFilter({ fromParam = 'from', toParam = 'to' }: { fromParam?: string; toParam?: string }) {
  const { get, set } = useListParams()
  const active = !!(get(fromParam) || get(toParam))
  const cls = 'h-full bg-transparent px-2 text-[12.5px] text-slate-900 focus:outline-none'
  return (
    <div
      className={clsx(
        'flex h-9 items-center rounded-lg border bg-field text-[12.5px] shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] focus-within:border-brand-500 focus-within:ring-[3px] focus-within:ring-brand-500/10',
        active ? 'border-brand-500' : 'border-slate-300',
      )}
    >
      <input type="date" aria-label="From date" className={cls} value={get(fromParam)} max={get(toParam) || undefined} onChange={(e) => set({ [fromParam]: e.target.value })} />
      <span className="text-slate-400">–</span>
      <input type="date" aria-label="To date" className={cls} value={get(toParam)} min={get(fromParam) || undefined} onChange={(e) => set({ [toParam]: e.target.value })} />
    </div>
  )
}
