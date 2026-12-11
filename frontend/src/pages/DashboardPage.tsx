import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  CalendarClock,
  CalendarDays,
  FileText,
  HandCoins,
  Package,
  PackageX,
  Plus,
  Receipt,
  Settings,
  ShoppingCart,
  TrendingUp,
  Trophy,
  Truck,
  Undo2,
  UserRound,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { BarChart } from '@/components/BarChart'
import { Badge, Card, StatCard } from '@/components/ui/Feedback'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { SALE_STATUS } from '@/lib/labels'
import type { SaleRow } from '@/lib/types'
import { useAuth, useCan } from '@/stores/auth'

interface Dashboard {
  low_stock: number
  out_of_stock: number
  near_expiry: number
  expired: number
  near_expiry_days: number
  products: number
  bills_today: number
  low_stock_items: { id: number; name: string; sku: string | null; unit: string | null; stock_qty: string; reorder_level: string; image_url: string | null }[]
  sales_today?: string
  returns_today?: string
  supplier_due?: string
  customer_due?: string
  expenses_today?: string
  last_7_days?: { date: string; bills: number; total: string; returns: string; net: string }[]
  payments_today?: { method: string; label: string; bills: number; total: string }[]
  top_products?: { id: number; name: string; quantity: string; revenue: string }[]
  recent_sales?: (Pick<SaleRow, 'id' | 'invoice_no' | 'total' | 'due' | 'status' | 'sold_at'> & { customer: { name: string } | null })[]
  profit_today?: string
  net_profit_today?: string
}

/** Fixed colour per slot, checked for colour-blind separation; the legend always names each slice with its amount. */
// Checked for colour-blind separation on the dark card (#0b1f3a); the last slot is the neutral 'Other'.
const SLICE_COLORS = ['#c4913f', '#3d7fe8', '#1f9e6c', '#8a68e6', '#5c7290']

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

/** DSH-01..03: today's numbers, what needs attention, and shortcuts. */
export function DashboardPage() {
  const user = useAuth((s) => s.user)
  const can = useCan()
  const { money, qty, date } = useFormat()
  const { data: d } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await api.get<Dashboard>('dashboard')).data,
    refetchInterval: 60_000,
    staleTime: 10_000,
  })

  const alerts: { icon: LucideIcon; text: string; to: string; tone: 'red' | 'amber' }[] = []
  if (d && can('stock.view')) {
    if (d.out_of_stock > 0) alerts.push({ icon: PackageX, text: `${d.out_of_stock} ${plural(d.out_of_stock, 'product is', 'products are')} out of stock`, to: '/stock?status=out', tone: 'red' })
    if (d.expired > 0) alerts.push({ icon: CalendarClock, text: `${d.expired} ${plural(d.expired, 'batch has', 'batches have')} expired — take off the shelf`, to: '/stock?tab=expiry&expiry=expired', tone: 'red' })
    if (d.low_stock > 0) alerts.push({ icon: AlertTriangle, text: `${d.low_stock} ${plural(d.low_stock, 'product is', 'products are')} running low`, to: '/stock?status=low', tone: 'amber' })
    if (d.near_expiry > 0) alerts.push({ icon: CalendarClock, text: `${d.near_expiry} ${plural(d.near_expiry, 'batch expires', 'batches expire')} within ${d.near_expiry_days} days`, to: `/stock?tab=expiry&expiry=${d.near_expiry_days <= 7 ? 7 : d.near_expiry_days <= 30 ? 30 : 60}`, tone: 'amber' })
  }
  if (d && Number(d.supplier_due) > 0 && can('suppliers.view')) alerts.push({ icon: Truck, text: `You owe suppliers ${money(d.supplier_due)}`, to: '/suppliers', tone: 'amber' })

  const withMoney = d?.sales_today !== undefined
  const avgBill = d && withMoney && d.bills_today > 0 ? Number(d.sales_today) / d.bills_today : 0
  const [today] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight tracking-[0.01em] text-slate-900 lg:text-[32px]">
            {greeting()}, {user?.name.split(' ')[0] ?? ''}!
          </h1>
          <p className="mt-1 text-sm text-slate-500">Here is what is happening in your shop today.</p>
        </div>
        <div className="flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-card px-4 text-sm font-medium text-slate-700">
          <CalendarDays className="size-4 text-brand-600" /> {today}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {withMoney ? (
          <>
            <StatCard tone="green" icon={<ShoppingCart />} label="Sales today" value={money(d.sales_today)} hint={Number(d.returns_today) > 0 ? `${money(d.returns_today)} returned` : undefined} />
            <StatCard tone="blue" icon={<FileText />} label="Bills today" value={d.bills_today} hint={d.bills_today > 0 ? `Average bill ${money(avgBill)}` : undefined} />
            {d.profit_today !== undefined ? (
              <StatCard tone="amber" icon={<TrendingUp />} label="Gross profit today" value={money(d.profit_today)} hint={`After expenses & waste: ${money(d.net_profit_today)}`} />
            ) : (
              <StatCard tone="amber" icon={<Wallet />} label="Expenses today" value={money(d.expenses_today)} />
            )}
            <StatCard tone="purple" icon={<HandCoins />} label="Customers owe you" value={money(d.customer_due)} />
          </>
        ) : (
          <>
            <StatCard tone="blue" icon={<FileText />} label="Bills today" value={d?.bills_today ?? '…'} />
            <StatCard tone="green" icon={<Package />} label="Active products" value={d?.products ?? '…'} />
            <StatCard tone="amber" icon={<AlertTriangle />} label="Running low" value={d?.low_stock ?? '…'} />
            <StatCard tone="red" icon={<PackageX />} label="Out of stock" value={d?.out_of_stock ?? '…'} />
          </>
        )}
      </div>

      {d?.last_7_days && (
        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Card className="p-5">
            <CardTitle icon={<BarChart3 />} title="Sales overview" sub="Net sales, last 7 days" link={can('reports.view') ? { to: '/reports?r=sales', label: 'Full report' } : undefined} />
            <div className="mt-4">
              <BarChart
                height={220}
                ariaLabel="Net sales in the last 7 days"
                format={money}
                data={d.last_7_days.map((r) => ({ key: r.date, label: new Date(`${r.date}T00:00`).toLocaleDateString('en', { weekday: 'short', day: 'numeric' }), value: Number(r.net), tooltip: `${date(r.date)} · ${r.bills} bills` }))}
              />
            </div>
          </Card>
          <Card className="p-5">
            <CardTitle icon={<Trophy />} title="Top selling products" sub="This week, by quantity" link={can('reports.view') ? { to: '/reports?r=products', label: 'View all' } : undefined} />
            {d.top_products && d.top_products.length > 0 ? (
              <ol className="mt-3 divide-y divide-slate-100">
                {d.top_products.map((p, i) => (
                  <li key={p.id} className="flex items-center gap-3 py-2.5">
                    <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${i === 0 ? 'bg-brand-500 text-ink' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500">{qty(p.quantity)} sold</p>
                    </div>
                    <span className="text-sm font-semibold text-slate-900 tabular-nums">{money(p.revenue)}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <Empty text="No sales this week yet." />
            )}
          </Card>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-3">
        {can('stock.view') && (
          <Card className="overflow-hidden">
            <div className="p-5 pb-3">
              <CardTitle icon={<AlertTriangle />} iconClass="text-rose-500" title="Low stock alerts" link={{ to: '/stock?status=low', label: 'View all' }} />
            </div>
            {d && d.low_stock_items.length > 0 ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/70 text-left text-xs text-slate-500">
                    <th className="px-5 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 text-right font-medium">In stock</th>
                    <th className="px-5 py-2 text-right font-medium">Reorder at</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.low_stock_items.map((p) => (
                    <tr key={p.id}>
                      <td className="px-5 py-2.5">
                        <Link to={`/products/${p.id}/edit`} className="flex items-center gap-3 hover:text-brand-700">
                          {p.image_url ? <img src={p.image_url} alt="" className="size-8 rounded-lg object-cover" /> : <span className="flex size-8 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><Package className="size-4" /></span>}
                          <span className="truncate font-medium text-slate-800">{p.name}</span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-600 tabular-nums">{qty(p.stock_qty)} {p.unit}</td>
                      <td className="px-5 py-2.5 text-right">
                        {Number(p.stock_qty) <= 0 ? <Badge tone="red">Out</Badge> : <Badge tone="red">{qty(p.reorder_level)} {p.unit}</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="px-5 pb-5">
                <Empty text={d ? 'Everything is well stocked.' : 'Loading…'} />
              </div>
            )}
          </Card>
        )}

        {d?.recent_sales && (
          <Card className="overflow-hidden">
            <div className="p-5 pb-3">
              <CardTitle icon={<Receipt />} title="Recent transactions" link={can('sales.view') ? { to: '/sales', label: 'View all' } : undefined} />
            </div>
            {d.recent_sales.length > 0 ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-y border-slate-100 bg-slate-50/70 text-left text-xs text-slate-500">
                    <th className="px-5 py-2 font-medium">Bill</th>
                    <th className="px-3 py-2 font-medium">Customer</th>
                    <th className="px-5 py-2 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {d.recent_sales.map((s) => (
                    <tr key={s.id} className="hover:bg-brand-50/40">
                      <td className="px-5 py-2.5">
                        <Link to={can('sales.view') ? `/sales/${s.id}` : '#'} className="font-medium text-slate-800 hover:text-brand-700">{s.invoice_no}</Link>
                        <p className="text-xs text-slate-500">{date(s.sold_at, true)}</p>
                      </td>
                      <td className="max-w-36 truncate px-3 py-2.5 text-slate-600">{s.customer?.name ?? 'Walk-in'}</td>
                      <td className="px-5 py-2.5 text-right">
                        <p className="font-semibold text-slate-900 tabular-nums">{money(s.total)}</p>
                        {s.status !== 'completed' && <Badge tone={SALE_STATUS[s.status].tone}>{SALE_STATUS[s.status].label}</Badge>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="px-5 pb-5">
                <Empty text="No bills yet." />
              </div>
            )}
          </Card>
        )}

        {d?.payments_today && (
          <Card className="p-5">
            <CardTitle icon={<Wallet />} title="Payments today" sub="How customers paid" />
            <PaymentDonut rows={d.payments_today} money={money} />
          </Card>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <CardTitle icon={<CalendarClock />} title="Needs your attention" />
          {alerts.length > 0 ? (
            <div className="mt-3 space-y-2">
              {alerts.map((a) => (
                <Link
                  key={a.text}
                  to={a.to}
                  className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm ${a.tone === 'red' ? 'bg-rose-50 text-rose-800 hover:bg-rose-100' : 'bg-amber-50 text-amber-900 hover:bg-amber-100'}`}
                >
                  <a.icon className="size-5 shrink-0" />
                  <span className="flex-1">{a.text}</span>
                  <ArrowRight className="size-4" />
                </Link>
              ))}
            </div>
          ) : (
            <Empty text={d ? 'Nothing needs attention right now.' : 'Loading…'} />
          )}
        </Card>

        <Card className="p-5">
          <CardTitle icon={<Boxes />} title="Quick actions" />
          <div className="mt-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {can('pos.access') && <Action to="/pos" icon={<ShoppingCart />} label="New sale" tile="bg-brand-50 text-brand-700" />}
            {can('products.create') && <Action to="/products/new" icon={<Plus />} label="Add product" tile="bg-blue-50 text-blue-700" />}
            {can('purchases.create') && <Action to="/purchases/new" icon={<Truck />} label="Purchase" tile="bg-orange-50 text-orange-700" />}
            {can('customers.view') && <Action to="/customers" icon={<UserRound />} label="Customers" tile="bg-violet-50 text-violet-700" />}
            {can('sales.return') && <Action to="/sales/return" icon={<Undo2 />} label="Take return" tile="bg-rose-50 text-rose-700" />}
            {can('expenses.create') && <Action to="/expenses" icon={<Wallet />} label="Expense" tile="bg-amber-50 text-amber-800" />}
            {can('reports.view') && <Action to="/reports" icon={<BarChart3 />} label="Reports" tile="bg-sky-50 text-sky-700" />}
            {can('settings.view') && <Action to="/settings" icon={<Settings />} label="Settings" tile="bg-slate-100 text-slate-700" />}
          </div>
        </Card>
      </div>
    </>
  )
}

function CardTitle({ icon, title, sub, link, iconClass = 'text-brand-600' }: { icon: ReactNode; title: string; sub?: string; link?: { to: string; label: string }; iconClass?: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <span className={`[&_svg]:size-5 ${iconClass}`}>{icon}</span>
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {sub && <p className="text-xs text-slate-500">{sub}</p>}
        </div>
      </div>
      {link && (
        <Link to={link.to} className="flex shrink-0 items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          {link.label} <ArrowRight className="size-3.5" />
        </Link>
      )}
    </div>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="py-8 text-center text-sm text-slate-500">{text}</p>
}

function Action({ to, icon, label, tile }: { to: string; icon: ReactNode; label: string; tile: string }) {
  return (
    <Link to={to} className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 p-3 text-center transition hover:border-brand-300 hover:shadow-sm">
      <span className={`flex size-10 items-center justify-center rounded-xl [&_svg]:size-5 ${tile}`}>{icon}</span>
      <span className="text-xs font-medium text-slate-700">{label}</span>
    </Link>
  )
}

/** Part-to-whole of today's takings by payment method; the legend carries every name and amount. */
function PaymentDonut({ rows, money }: { rows: { method: string; label: string; total: string }[]; money: (v: number | string) => string }) {
  const total = rows.reduce((s, r) => s + Number(r.total), 0)
  if (total <= 0) return <Empty text="No payments yet today." />
  const r = 52
  const c = 2 * Math.PI * r
  const gap = rows.length > 1 ? 2 : 0
  const slices = rows.reduce<{ r: (typeof rows)[number]; color: string; len: number; at: number; pct: number }[]>((acc, row, i) => {
    const len = (Number(row.total) / total) * c
    const at = acc.length ? acc[acc.length - 1].at + acc[acc.length - 1].len : 0
    return [...acc, { r: row, color: row.method === 'due' ? SLICE_COLORS[4] : SLICE_COLORS[Math.min(i, 3)], len, at, pct: (Number(row.total) / total) * 100 }]
  }, [])

  return (
    <div className="mt-4 flex flex-wrap items-center gap-6">
      <div className="relative size-36 shrink-0">
        <svg viewBox="0 0 128 128" className="size-full -rotate-90" role="img" aria-label="Payments today by method">
          <circle cx="64" cy="64" r={r} fill="none" stroke="var(--color-slate-100)" strokeWidth="16" />
          {slices.map((s) => (
            <circle key={s.r.method} cx="64" cy="64" r={r} fill="none" stroke={s.color} strokeWidth="16" strokeDasharray={`${Math.max(0, s.len - gap)} ${c}`} strokeDashoffset={-s.at} />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-base font-bold text-slate-900">{money(total)}</span>
          <span className="text-xs text-slate-500">Total</span>
        </div>
      </div>
      <ul className="min-w-40 flex-1 space-y-2.5 text-sm">
        {slices.map((s) => (
          <li key={s.r.method} className="flex items-center gap-2.5">
            <span className="size-3 shrink-0 rounded-full" style={{ background: s.color }} />
            <span className="flex-1 text-slate-700">{s.r.label}</span>
            <span className="text-slate-500 tabular-nums">{s.pct.toFixed(1)}%</span>
            <span className="w-24 text-right font-medium text-slate-900 tabular-nums">{money(s.r.total)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
