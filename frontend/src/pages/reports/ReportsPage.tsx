import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Loader2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { REPORTS } from '@/lib/reports'
import { Select } from '@/components/ui/Select'
import { BarChart } from '@/components/BarChart'
import { ExportMenu } from '@/components/ExportMenu'
import { Card, PageHeader, StatCard, StatGrid } from '@/components/ui/Feedback'
import { api, errorMessage } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useLookups } from '@/lib/lookups'
import { monthStartISO, todayISO, useSuppliers } from '@/lib/options'
import { useCan } from '@/stores/auth'

type Money = string

/** RPT-01..13. Every report can be downloaded as Excel, PDF or CSV (made on the server). */
export function ReportsPage() {
  const [params] = useSearchParams()
  // A fresh view per report, so its default date range applies when picked from the sidebar too.
  return <ReportsView key={params.get('r') ?? ''} />
}

function ReportsView() {
  const can = useCan()
  const [params, setParams] = useSearchParams()
  const reports = REPORTS.filter((r) => !r.permission || can(r.permission))
  const active = reports.find((r) => r.key === params.get('r')) ?? reports[0]
  const [from, setFrom] = useState(params.get('from') ?? (active.range === 'day' ? todayISO() : monthStartISO()))
  const [to, setTo] = useState(params.get('to') ?? todayISO())

  const pick = (key: string) => {
    const def = REPORTS.find((r) => r.key === key)!
    if (def.range === 'day') {
      setFrom(todayISO())
      setTo(todayISO())
    } else if (active.range === 'day') {
      setFrom(monthStartISO())
      setTo(todayISO())
    }
    setParams({ r: key }, { replace: true })
  }

  const range = { from, to }
  const ranged = active.range !== 'none'

  return (
    <>
      <PageHeader title={active.label} description={`${active.hint}. Set the dates and download it as Excel, PDF or CSV.`} />
      <div className="grid gap-6">
        {/* On big screens the sidebar's "Reports & Analytics" menu lists the reports; this row is for phones and tablets. */}
        <nav className="flex gap-1 overflow-x-auto lg:hidden" aria-label="Reports">
          {reports.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => pick(r.key)}
              className={clsx(
                'shrink-0 rounded-xl border px-3 py-2 text-left transition-colors',
                r.key === active.key ? 'border-brand-200 bg-brand-50' : 'border-slate-200 bg-card hover:bg-slate-50',
              )}
            >
              <span className={clsx('block text-sm font-medium', r.key === active.key ? 'text-brand-800' : 'text-slate-700')}>{r.label}</span>
                          </button>
          ))}
          <Link to="/stock" className="shrink-0 rounded-xl border border-slate-200 bg-card px-3 py-2 hover:bg-slate-50">
            <span className="block text-sm font-medium text-slate-700">Stock report ↗</span>
          </Link>
        </nav>

        <div className="min-w-0 space-y-5">
          {ranged && (
            <Card className="flex flex-wrap items-end gap-3 p-4">
              <label className="text-xs font-medium text-slate-600">
                From
                <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <label className="text-xs font-medium text-slate-600">
                To
                <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              </label>
              <div className="flex flex-wrap gap-1.5">
                <Quick label="Today" onClick={() => { setFrom(todayISO()); setTo(todayISO()) }} />
                <Quick label="Yesterday" onClick={() => { setFrom(daysAgo(1)); setTo(daysAgo(1)) }} />
                <Quick label="This week" onClick={() => { setFrom(weekStart()); setTo(todayISO()) }} />
                <Quick label="Last 7 days" onClick={() => { setFrom(daysAgo(6)); setTo(todayISO()) }} />
                <Quick label="This month" onClick={() => { setFrom(monthStartISO()); setTo(todayISO()) }} />
                <Quick label="Last month" onClick={() => { const [a, b] = lastMonth(); setFrom(a); setTo(b) }} />
              </div>
            </Card>
          )}
          {active.key === 'sales' && <SalesReport {...range} />}
          {active.key === 'monthly' && <MonthlyReport />}
          {active.key === 'products' && <ProductsReport {...range} />}
          {active.key === 'profit-loss' && <ProfitLossReport {...range} />}
          {active.key === 'purchases' && <PurchasesReport {...range} />}
          {active.key === 'suppliers' && <SuppliersReport {...range} />}
          {active.key === 'expenses' && <ExpensesReport {...range} />}
          {active.key === 'customer-dues' && <CustomerDuesReport />}
          {active.key === 'waste' && <WasteReport {...range} />}
          {active.key === 'expiry' && <ExpiryReport />}
          {active.key === 'promos' && <PromosReport {...range} />}
        </div>
      </div>
    </>
  )
}

function Quick({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="h-8 rounded-full border border-slate-300 px-3 text-xs font-medium text-slate-600 hover:border-brand-400 hover:text-brand-700">
      {label}
    </button>
  )
}

function daysAgo(n: number) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return iso(d)
}
/** Bangladesh shops count the week from Saturday. */
function weekStart() {
  const d = new Date()
  d.setDate(d.getDate() - ((d.getDay() + 1) % 7))
  return iso(d)
}
function lastMonth(): [string, string] {
  const d = new Date()
  return [iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)), iso(new Date(d.getFullYear(), d.getMonth(), 0))]
}
function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Loads one report and renders the shared frame: title, download button, loading and errors. */
function useReport<T>(name: string, params: Record<string, string>) {
  return useQuery({
    queryKey: ['reports', name, params],
    queryFn: async () => (await api.get<T>(`reports/${name}`, { params })).data,
    placeholderData: (prev) => prev,
  })
}

function Frame({ title, name, params, query, children }: { title: string; name: string; params: Record<string, string>; query: { isFetching: boolean; error: unknown; data: unknown }; children: ReactNode }) {
  const can = useCan()
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
          {title}
          {query.isFetching && <Loader2 className="size-4 animate-spin text-slate-400" />}
        </h2>
        {can('reports.export') && name !== 'expiry' && <ExportMenu path={`reports/${name}`} params={params} />}
      </div>
      {query.error ? (
        <Card className="p-6 text-sm text-red-700">{errorMessage(query.error)}</Card>
      ) : !query.data ? (
        <Card className="p-10 text-center text-sm text-slate-500">Loading…</Card>
      ) : (
        children
      )}
    </section>
  )
}

function Table({ head, rows, foot, empty = 'Nothing in this period.' }: { head: { label: string; right?: boolean }[]; rows: ReactNode[][]; foot?: ReactNode[]; empty?: string }) {
  return (
    <Card className="overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
            {head.map((h, i) => <th key={i} className={clsx('px-4 py-3', h.right && 'text-right')}>{h.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.length === 0 ? (
            <tr><td colSpan={head.length} className="px-4 py-8 text-center text-slate-500">{empty}</td></tr>
          ) : (
            rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j} className={clsx('px-4 py-2.5', head[j]?.right && 'text-right tabular-nums')}>{c}</td>)}</tr>
            ))
          )}
        </tbody>
        {foot && rows.length > 0 && (
          <tfoot>
            <tr className="border-t border-slate-200 bg-brand-50/50 font-semibold">{foot.map((c, j) => <td key={j} className={clsx('px-4 py-3', head[j]?.right && 'text-right tabular-nums')}>{c}</td>)}</tr>
          </tfoot>
        )}
      </table>
    </Card>
  )
}

function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="p-5">
      <h3 className="mb-4 text-sm font-semibold text-slate-700">{title}</h3>
      {children}
    </Card>
  )
}

interface DayRow { date: string; bills: number; total: Money; returns: Money; net: Money }

/* RPT-01 */
function SalesReport(range: { from: string; to: string }) {
  const { money, date } = useFormat()
  const q = useReport<{
    bills: number; subtotal: Money; discount: Money; promo_discount: Money; vat: Money; total: Money; returns: Money; net: Money; average_bill: Money
    by_cashier: { id: number; name: string; bills: number; total: Money }[]
    by_method: { method: string; label: string; bills: number; total: Money }[]
    refunds_by_method: { method: string; label: string; total: Money }[]
    by_day: DayRow[]
  }>('sales', range)
  const d = q.data
  return (
    <Frame title="Sales report" name="sales" params={range} query={q}>
      {d && (
        <>
          <StatGrid>
            <StatCard label="Net sales" value={money(d.net)} tone="green" hint={`${money(d.total)} sold − ${money(d.returns)} returned`} />
            <StatCard label="Bills" value={d.bills} hint={`Average bill ${money(d.average_bill)}`} />
            <StatCard label="Discounts given" value={money(d.discount)} tone="amber" hint={Number(d.promo_discount) > 0 ? `incl. promo ${money(d.promo_discount)}` : undefined} />
            <StatCard label="VAT collected" value={money(d.vat)} />
          </StatGrid>
          {d.by_day.length > 1 && (
            <ChartCard title="Net sales per day">
              <BarChart ariaLabel="Net sales per day" format={money} data={d.by_day.map((r) => ({ key: r.date, label: r.date.slice(8), value: Number(r.net), tooltip: `${date(r.date)} · ${r.bills} bills` }))} />
            </ChartCard>
          )}
          <div className="grid gap-5 xl:grid-cols-2">
            <Table head={[{ label: 'Paid by' }, { label: 'Bills', right: true }, { label: 'Amount', right: true }]} rows={d.by_method.map((m) => [m.label, m.bills, money(m.total)])} />
            <Table head={[{ label: 'Cashier' }, { label: 'Bills', right: true }, { label: 'Sales', right: true }]} rows={d.by_cashier.map((c) => [c.name, c.bills, money(c.total)])} />
          </div>
          {d.refunds_by_method.length > 0 && (
            <Table head={[{ label: 'Refunds given by' }, { label: 'Amount', right: true }]} rows={d.refunds_by_method.map((r) => [r.label, money(r.total)])} />
          )}
          <Table
            head={[{ label: 'Date' }, { label: 'Bills', right: true }, { label: 'Sales', right: true }, { label: 'Returns', right: true }, { label: 'Net', right: true }]}
            rows={d.by_day.map((r) => [date(r.date), r.bills, money(r.total), money(r.returns), money(r.net)])}
            foot={['Total', d.bills, money(d.total), money(d.returns), money(d.net)]}
          />
        </>
      )}
    </Frame>
  )
}

/* RPT-02 */
function MonthlyReport() {
  const { money, date } = useFormat()
  const [now] = useState(() => new Date())
  const [year, setYear] = useState(now.getFullYear())
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [view, setView] = useState<'month' | 'year'>('month')
  const params = { year: String(year), month: String(month), view }
  const q = useReport<{ days: DayRow[]; months: (DayRow & { month: string; label: string })[]; month_net: Money; month_bills: number; average_per_day: Money; year_net: Money }>('monthly', params)
  const d = q.data
  const monthName = (m: number) => new Date(2000, m - 1, 1).toLocaleString('en', { month: 'long' })
  return (
    <>
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="flex rounded-lg border border-slate-300 p-0.5">
          {(['month', 'year'] as const).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} className={clsx('rounded-md px-3 py-1.5 text-sm font-medium', view === v ? 'bg-brand-500 text-ink' : 'text-slate-600')}>
              {v === 'month' ? 'One month' : 'Whole year'}
            </button>
          ))}
        </div>
        {view === 'month' && (
          <div className="w-40"><Select value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Month">
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}
          </Select></div>
        )}
        <div className="w-28"><Select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
          {Array.from({ length: 6 }, (_, i) => now.getFullYear() - i).map((y) => <option key={y}>{y}</option>)}
        </Select></div>
      </Card>
      <Frame title={view === 'month' ? `Sales in ${monthName(month)} ${year}` : `Sales in ${year}`} name="monthly" params={params} query={q}>
        {d && view === 'month' && (
          <>
            <StatGrid>
              <StatCard label="Net sales" value={money(d.month_net)} tone="green" />
              <StatCard label="Bills" value={d.month_bills} />
              <StatCard label="Average per selling day" value={money(d.average_per_day)} />
            </StatGrid>
            <ChartCard title="Net sales per day">
              <BarChart ariaLabel="Net sales per day" format={money} data={d.days.map((r) => ({ key: r.date, label: String(Number(r.date.slice(8))), value: Number(r.net), tooltip: `${date(r.date)} · ${r.bills} bills` }))} />
            </ChartCard>
            <Table
              head={[{ label: 'Date' }, { label: 'Bills', right: true }, { label: 'Sales', right: true }, { label: 'Returns', right: true }, { label: 'Net', right: true }]}
              rows={d.days.filter((r) => r.bills > 0 || Number(r.returns) > 0).map((r) => [date(r.date), r.bills, money(r.total), money(r.returns), money(r.net)])}
              foot={['Total', d.month_bills, '', '', money(d.month_net)]}
            />
          </>
        )}
        {d && view === 'year' && (
          <>
            <StatGrid>
              <StatCard label="Net sales this year" value={money(d.year_net)} tone="green" />
              <StatCard label="Bills" value={d.months.reduce((s, m) => s + m.bills, 0)} />
            </StatGrid>
            <ChartCard title="Net sales per month">
              <BarChart ariaLabel="Net sales per month" format={money} data={d.months.map((m) => ({ key: m.month, label: m.label, value: Number(m.net), tooltip: `${m.label} ${year} · ${m.bills} bills` }))} />
            </ChartCard>
            <Table
              head={[{ label: 'Month' }, { label: 'Bills', right: true }, { label: 'Sales', right: true }, { label: 'Returns', right: true }, { label: 'Net', right: true }]}
              rows={d.months.map((m) => [m.label, m.bills, money(m.total), money(m.returns), money(m.net)])}
              foot={['Total', d.months.reduce((s, m) => s + m.bills, 0), '', '', money(d.year_net)]}
            />
          </>
        )}
      </Frame>
    </>
  )
}

/* RPT-03 / RPT-04 */
function ProductsReport(range: { from: string; to: string }) {
  const can = useCan()
  const { money, qty } = useFormat()
  const { categories } = useLookups()
  const [by, setBy] = useState('quantity')
  const [category, setCategory] = useState('')
  const [limit, setLimit] = useState('20')
  const params: Record<string, string> = { ...range, by, limit, ...(category ? { category_id: category } : {}) }
  const profit = can('reports.view_profit')
  const q = useReport<{
    products: { id: number; name: string; sku: string; category: string | null; quantity: string; revenue: Money; cost: Money | null; profit: Money | null; margin_percent: string | null }[]
    categories: { category: string; quantity: string; revenue: Money; profit: Money | null }[]
  }>('products', params)
  const d = q.data
  return (
    <>
      <Card className="flex flex-wrap items-end gap-3 p-4">
        <div className="w-48"><Select value={by} onChange={(e) => setBy(e.target.value)} aria-label="Rank by">
          <option value="quantity">Most sold (quantity)</option>
          <option value="revenue">Most money taken</option>
          {profit && <option value="profit">Most profit</option>}
        </Select></div>
        <div className="w-56"><Select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="">All categories</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select></div>
        <div className="w-32"><Select value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="How many">
          {['10', '20', '50', '100'].map((l) => <option key={l} value={l}>Top {l}</option>)}
        </Select></div>
      </Card>
      <Frame title="Best selling products" name="products" params={params} query={q}>
        {d && (
          <>
            <Table
              head={[{ label: '#' }, { label: 'Product' }, { label: 'Category' }, { label: 'Sold', right: true }, { label: 'Revenue', right: true }, ...(profit ? [{ label: 'Cost', right: true }, { label: 'Profit', right: true }, { label: 'Margin', right: true }] : [])]}
              rows={d.products.map((p, i) => [
                i + 1,
                <span key="n"><span className="font-medium text-slate-900">{p.name}</span> <span className="text-xs text-slate-500">{p.sku}</span></span>,
                p.category ?? '—',
                qty(p.quantity),
                money(p.revenue),
                ...(profit ? [money(p.cost), <span key="p" className={Number(p.profit) < 0 ? 'text-red-600' : ''}>{money(p.profit)}</span>, p.margin_percent !== null ? `${Number(p.margin_percent).toFixed(1)}%` : '—'] : []),
              ])}
            />
            <h3 className="text-sm font-semibold text-slate-700">By category</h3>
            <Table
              head={[{ label: 'Category' }, { label: 'Sold', right: true }, { label: 'Revenue', right: true }, ...(profit ? [{ label: 'Profit', right: true }] : [])]}
              rows={d.categories.map((c) => [c.category, qty(c.quantity), money(c.revenue), ...(profit ? [money(c.profit)] : [])])}
            />
          </>
        )}
      </Frame>
    </>
  )
}

function PLLine({ label, value, minus, strong, indent, money }: { label: string; value: Money; minus?: boolean; strong?: boolean; indent?: boolean; money: (v: Money) => string }) {
  return (
    <div className={clsx('flex justify-between px-5 py-2.5', strong && 'bg-slate-50 font-semibold text-slate-900', indent && 'pl-10 text-slate-600')}>
      <span>{label}</span>
      <span className="tabular-nums">{minus && Number(value) !== 0 ? '−' : ''}{money(value)}</span>
    </div>
  )
}

/* RPT-05 */
function ProfitLossReport(range: { from: string; to: string }) {
  const { money } = useFormat()
  const q = useReport<{
    gross_sales: Money; discounts: Money; promo_discounts: Money; returns: Money; rounding: Money; net_sales: Money; cogs: Money; gross_profit: Money
    gross_margin_percent: string | null; expenses: { category: string; total: Money }[]; expense_total: Money; waste: { reason: string; total: Money }[]
    waste_total: Money; net_profit: Money; vat_collected: Money
  }>('profit-loss', range)
  const d = q.data
  return (
    <Frame title="Profit & loss" name="profit-loss" params={range} query={q}>
      {d && (
        <>
          <StatGrid>
            <StatCard label="Net sales" value={money(d.net_sales)} />
            <StatCard label="Gross profit" value={money(d.gross_profit)} tone="green" hint={d.gross_margin_percent ? `${Number(d.gross_margin_percent).toFixed(1)}% of sales` : undefined} />
            <StatCard label="Expenses + waste" value={money(Number(d.expense_total) + Number(d.waste_total))} tone="amber" />
            <StatCard label="Net profit" value={<span className={Number(d.net_profit) < 0 ? 'text-red-600' : ''}>{money(d.net_profit)}</span>} tone={Number(d.net_profit) < 0 ? 'red' : 'green'} />
          </StatGrid>
          <Card className="divide-y divide-slate-100 text-sm">
            <PLLine money={money} label="Sales (before discount, without VAT)" value={d.gross_sales} />
            <PLLine money={money} label={`Discounts${Number(d.promo_discounts) > 0 ? ` (promo ${money(d.promo_discounts)})` : ''}`} value={d.discounts} minus />
            <PLLine money={money} label="Customer returns" value={d.returns} minus />
            {Number(d.rounding) !== 0 && <PLLine money={money} label="Rounding" value={d.rounding} />}
            <PLLine money={money} label="Net sales" value={d.net_sales} strong />
            <PLLine money={money} label="Cost of goods sold" value={d.cogs} minus />
            <PLLine money={money} label="Gross profit" value={d.gross_profit} strong />
            {d.expenses.map((e) => <PLLine money={money} key={e.category} label={e.category} value={e.total} minus indent />)}
            <PLLine money={money} label="Total expenses" value={d.expense_total} minus />
            {d.waste.map((w) => <PLLine money={money} key={w.reason} label={`Waste: ${w.reason}`} value={w.total} minus indent />)}
            <PLLine money={money} label="Total waste" value={d.waste_total} minus />
            <div className={clsx('flex justify-between px-5 py-4 text-base font-bold', Number(d.net_profit) < 0 ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-800')}>
              <span>Net profit</span>
              <span className="tabular-nums">{money(d.net_profit)}</span>
            </div>
          </Card>
          <p className="text-xs text-slate-500">VAT collected in this period: {money(d.vat_collected)}. It belongs to the government, so it is not counted as income.</p>
        </>
      )}
    </Frame>
  )
}

/* RPT-07 */
function PurchasesReport(range: { from: string; to: string }) {
  const { money, date } = useFormat()
  const suppliers = useSuppliers()
  const [supplier, setSupplier] = useState('')
  const params: Record<string, string> = { ...range, ...(supplier ? { supplier_id: supplier } : {}) }
  const q = useReport<{
    count: number; total: Money; paid: Money; due: Money; returned: Money; discount: Money; costs: Money
    by_supplier: { id: number; name: string; count: number; total: Money; paid: Money; due: Money; returned: Money }[]
    by_day: { date: string; count: number; total: Money }[]
  }>('purchases', params)
  const d = q.data
  return (
    <>
      <Card className="p-4">
        <div className="w-64"><Select value={supplier} onChange={(e) => setSupplier(e.target.value)} aria-label="Supplier">
          <option value="">All suppliers</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select></div>
      </Card>
      <Frame title="Purchase report" name="purchases" params={params} query={q}>
        {d && (
          <>
            <StatGrid>
              <StatCard label="Purchases" value={d.count} hint={`Discount ${money(d.discount)} · transport & other ${money(d.costs)}`} />
              <StatCard label="Total bought" value={money(d.total)} />
              <StatCard label="Paid" value={money(d.paid)} tone="green" />
              <StatCard label="Still owed" value={money(d.due)} tone="red" />
            </StatGrid>
            {d.by_day.length > 1 && (
              <ChartCard title="Purchases per day">
                <BarChart ariaLabel="Purchases per day" format={money} data={d.by_day.map((r) => ({ key: r.date, label: r.date.slice(8, 10), value: Number(r.total), tooltip: `${date(r.date)} · ${r.count} purchases` }))} />
              </ChartCard>
            )}
            <Table
              head={[{ label: 'Supplier' }, { label: 'Purchases', right: true }, { label: 'Total', right: true }, { label: 'Paid', right: true }, { label: 'Returned', right: true }, { label: 'Due', right: true }]}
              rows={d.by_supplier.map((s) => [<Link key="l" to={`/suppliers/${s.id}`} className="font-medium text-brand-700 hover:underline">{s.name}</Link>, s.count, money(s.total), money(s.paid), money(s.returned), money(s.due)])}
              foot={['Total', d.count, money(d.total), money(d.paid), money(d.returned), money(d.due)]}
            />
          </>
        )}
      </Frame>
    </>
  )
}

/* RPT-08 */
function SuppliersReport(range: { from: string; to: string }) {
  const { money } = useFormat()
  const [search, setSearch] = useState('')
  const params: Record<string, string> = { ...range, ...(search ? { search } : {}) }
  type Row = { id: number; name: string; company: string | null; phone: string | null; opening: Money; purchases: Money; payments: Money; returns: Money; closing: Money; current_due: Money }
  const q = useReport<{ rows: Row[]; totals: Record<string, Money> }>('suppliers', params)
  const d = q.data
  return (
    <>
      <Card className="p-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search supplier" aria-label="Search supplier" className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </Card>
      <Frame title="Supplier balances" name="suppliers" params={params} query={q}>
        {d && (
          <Table
            head={[{ label: 'Supplier' }, { label: 'Owed before', right: true }, { label: 'Bought', right: true }, { label: 'Paid', right: true }, { label: 'Returned', right: true }, { label: 'Owed at end', right: true }, { label: 'Owed today', right: true }]}
            rows={d.rows.map((r) => [
              <span key="n"><Link to={`/suppliers/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.name}</Link>{r.company && <span className="block text-xs text-slate-500">{r.company}</span>}</span>,
              money(r.opening), money(r.purchases), money(r.payments), money(r.returns), money(r.closing),
              <span key="d" className={Number(r.current_due) > 0 ? 'font-semibold text-red-600' : ''}>{money(r.current_due)}</span>,
            ])}
            foot={['Total', money(d.totals.opening), money(d.totals.purchases), money(d.totals.payments), money(d.totals.returns), money(d.totals.closing), money(d.totals.current_due)]}
            empty="No suppliers."
          />
        )}
      </Frame>
    </>
  )
}

/* RPT-09 */
function ExpensesReport(range: { from: string; to: string }) {
  const { money } = useFormat()
  const q = useReport<{ total: Money; count: number; by_category: { id: number; category: string; count: number; total: Money }[]; by_month: { month: string; total: Money }[] }>('expenses', range)
  const d = q.data
  return (
    <Frame title="Expense report" name="expenses" params={range} query={q}>
      {d && (
        <>
          <StatGrid>
            <StatCard label="Total spent" value={money(d.total)} tone="red" />
            <StatCard label="Entries" value={d.count} />
          </StatGrid>
          <div className="grid gap-5 xl:grid-cols-2">
            <Table
              head={[{ label: 'Category' }, { label: 'Entries', right: true }, { label: 'Total', right: true }, { label: 'Share', right: true }]}
              rows={d.by_category.map((c) => [c.category, c.count, money(c.total), Number(d.total) ? `${((Number(c.total) / Number(d.total)) * 100).toFixed(0)}%` : '—'])}
              foot={['Total', d.count, money(d.total), '100%']}
            />
            <Table head={[{ label: 'Month' }, { label: 'Total', right: true }]} rows={d.by_month.map((m) => [m.month, money(m.total)])} />
          </div>
        </>
      )}
    </Frame>
  )
}

/* RPT-10 */
function CustomerDuesReport() {
  const { money, date } = useFormat()
  const [search, setSearch] = useState('')
  const params: Record<string, string> = search ? { search } : {}
  const q = useReport<{ rows: { id: number; name: string; phone: string | null; due: Money; due_limit: Money; last_sale_at: string | null; last_payment_at: string | null; oldest_unpaid: string | null }[]; total: Money; count: number }>('customer-dues', params)
  const d = q.data
  return (
    <>
      <Card className="p-4">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or phone" aria-label="Search customer" className="w-full max-w-xs rounded-lg border border-slate-300 px-3 py-2 text-sm" />
      </Card>
      <Frame title="Customer dues (today)" name="customer-dues" params={params} query={q}>
        {d && (
          <>
            <StatGrid>
              <StatCard label="Customers who owe" value={d.count} />
              <StatCard label="Total owed to the shop" value={money(d.total)} tone="red" />
            </StatGrid>
            <Table
              head={[{ label: 'Customer' }, { label: 'Due', right: true }, { label: 'Limit', right: true }, { label: 'Oldest unpaid bill' }, { label: 'Last bought' }, { label: 'Last paid' }]}
              rows={d.rows.map((r) => [
                <span key="n"><Link to={`/customers/${r.id}`} className="font-medium text-brand-700 hover:underline">{r.name}</Link>{r.phone && <span className="block text-xs text-slate-500">{r.phone}</span>}</span>,
                <span key="d" className="font-semibold text-red-600">{money(r.due)}</span>,
                Number(r.due_limit) > 0 ? money(r.due_limit) : 'No limit',
                date(r.oldest_unpaid),
                date(r.last_sale_at),
                r.last_payment_at ? date(r.last_payment_at) : 'Never',
              ])}
              foot={['Total', money(d.total), '', '', '', '']}
              empty="No customer owes money. 🎉"
            />
          </>
        )}
      </Frame>
    </>
  )
}

/* RPT-11 */
function WasteReport(range: { from: string; to: string }) {
  const { money, qty } = useFormat()
  const q = useReport<{ total: Money; count: number; by_reason: { reason: string; count: number; total: Money }[]; by_product: { id: number; name: string; quantity: string; total: Money }[] }>('waste', range)
  const d = q.data
  return (
    <Frame title="Waste & loss" name="waste" params={range} query={q}>
      {d && (
        <>
          <StatGrid>
            <StatCard label="Total loss" value={money(d.total)} tone="red" />
            <StatCard label="Entries" value={d.count} />
          </StatGrid>
          <div className="grid gap-5 xl:grid-cols-2">
            <Table head={[{ label: 'Reason' }, { label: 'Entries', right: true }, { label: 'Loss', right: true }]} rows={d.by_reason.map((r) => [<span key="r" className="capitalize">{r.reason}</span>, r.count, money(r.total)])} />
            <Table head={[{ label: 'Product' }, { label: 'Quantity', right: true }, { label: 'Loss', right: true }]} rows={d.by_product.map((p) => [p.name, qty(p.quantity), money(p.total)])} />
          </div>
          <p className="text-xs text-slate-500">See each entry on the <Link to="/wastes" className="text-brand-700 hover:underline">Waste page</Link>.</p>
        </>
      )}
    </Frame>
  )
}

/* RPT-12 */
function ExpiryReport() {
  const { money, qty } = useFormat()
  const q = useReport<Record<'expired' | 'within_7' | 'within_30' | 'within_60', { batches: number; quantity: string; value: Money }>>('expiry', {})
  const d = q.data
  const rows: { key: keyof NonNullable<typeof d>; label: string; tone: 'red' | 'amber' | 'brand' }[] = [
    { key: 'expired', label: 'Already expired', tone: 'red' },
    { key: 'within_7', label: 'Expires in 7 days', tone: 'red' },
    { key: 'within_30', label: 'In 8–30 days', tone: 'amber' },
    { key: 'within_60', label: 'In 31–60 days', tone: 'brand' },
  ]
  return (
    <Frame title="Expiry" name="expiry" params={{}} query={q}>
      {d && (
        <>
          <StatGrid>
            {rows.map((r) => (
              <StatCard key={r.key} label={r.label} value={`${d[r.key].batches} batches`} tone={r.tone} hint={`${qty(d[r.key].quantity)} units · ${money(d[r.key].value)} at cost`} />
            ))}
          </StatGrid>
          <p className="text-sm text-slate-600">
            The batch-by-batch list, with a button to write expired goods off as waste, is on the{' '}
            <Link to="/stock?tab=expiry" className="font-medium text-brand-700 hover:underline">Stock › Expiry</Link> page. It can be downloaded there too.
          </p>
        </>
      )}
    </Frame>
  )
}

/* RPT-13 */
function PromosReport(range: { from: string; to: string }) {
  const { money } = useFormat()
  const q = useReport<{ rows: { id: number; code: string; description: string | null; uses: number; customers: number; discount: Money; sales: Money; total_uses: number | null; usage_limit: number | null }[]; totals: { discount: Money; sales: Money; uses: number } }>('promos', range)
  const d = q.data
  return (
    <Frame title="Promo code report" name="promos" params={range} query={q}>
      {d && (
        <>
          <StatGrid>
            <StatCard label="Times used" value={d.totals.uses} />
            <StatCard label="Discount given" value={money(d.totals.discount)} tone="amber" />
            <StatCard label="Sales on those bills" value={money(d.totals.sales)} tone="green" />
          </StatGrid>
          <Table
            head={[{ label: 'Code' }, { label: 'Used', right: true }, { label: 'Customers', right: true }, { label: 'Discount', right: true }, { label: 'Sales', right: true }, { label: 'Used in total', right: true }]}
            rows={d.rows.map((r) => [
              <span key="c"><span className="font-mono font-medium">{r.code}</span>{r.description && <span className="block text-xs text-slate-500">{r.description}</span>}</span>,
              r.uses, r.customers, money(r.discount), money(r.sales), r.usage_limit ? `${r.total_uses} / ${r.usage_limit}` : r.total_uses ?? '—',
            ])}
            foot={['Total', d.totals.uses, '', money(d.totals.discount), money(d.totals.sales), '']}
            empty="No promo codes used in this period."
          />
        </>
      )}
    </Frame>
  )
}
