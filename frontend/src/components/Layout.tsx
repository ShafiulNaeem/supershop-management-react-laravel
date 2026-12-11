import clsx from 'clsx'
import {
  BarChart3,
  Boxes,
  Building2,
  ChevronDown,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Maximize,
  Menu,
  Minimize,
  Package,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Store,
  Truck,
  UserRound,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react'
import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api } from '@/lib/api'
import { useDocumentTitle, useShopName } from '@/lib/branding'
import { env } from '@/lib/env'
import { ThemeToggle } from './ThemeToggle'
import { SETTINGS_SECTIONS, STOCK_VIEWS } from '@/lib/labels'
import { REPORTS } from '@/lib/reports'
import { useAuth, useCan } from '@/stores/auth'

/** A page in the menu. `to` may carry a query (?tab=…); `isDefault` marks the view shown when that query is missing. */
interface Leaf {
  to: string
  label: string
  permission?: string
  isDefault?: boolean
}

interface Entry {
  label: string
  icon: LucideIcon
  to?: string
  permission?: string
  children?: Leaf[]
}

const menu: Entry[] = [
  { label: 'Dashboard', icon: LayoutDashboard, to: '/' },
  { label: 'Point of Sale (POS)', icon: ShoppingCart, to: '/pos', permission: 'pos.access' },
  {
    label: 'Sales & Returns',
    icon: Receipt,
    children: [
      { to: '/sales', label: 'All sales', permission: 'sales.view' },
      { to: '/sales/return', label: 'Take a return', permission: 'sales.return' },
      { to: '/sale-returns', label: 'Customer returns', permission: 'sales.view' },
      { to: '/shifts', label: 'Shifts & cash', permission: 'shifts.view' },
    ],
  },
  {
    label: 'Products',
    icon: Package,
    children: [
      { to: '/products', label: 'All products', permission: 'products.view' },
      { to: '/products/new', label: 'Add product', permission: 'products.create' },
      { to: '/categories', label: 'Categories', permission: 'categories.view' },
      { to: '/subcategories', label: 'Subcategories', permission: 'subcategories.view' },
      { to: '/units', label: 'Units', permission: 'units.view' },
      { to: '/promo-codes', label: 'Promo codes', permission: 'promo_codes.view' },
    ],
  },
  {
    label: 'Inventory & Stock',
    icon: Boxes,
    children: [
      ...STOCK_VIEWS.map((v, i) => ({ to: i === 0 ? '/stock' : `/stock?tab=${v.key}`, label: v.label, permission: 'stock.view', isDefault: i === 0 })),
      { to: '/wastes', label: 'Waste & damage', permission: 'wastes.view' },
    ],
  },
  {
    label: 'Purchases',
    icon: Truck,
    children: [
      { to: '/purchases', label: 'All purchases', permission: 'purchases.view' },
      { to: '/purchases/new', label: 'New purchase', permission: 'purchases.create' },
      { to: '/purchase-returns', label: 'Returns to supplier', permission: 'purchases.view' },
    ],
  },
  { label: 'Suppliers', icon: Building2, to: '/suppliers', permission: 'suppliers.view' },
  { label: 'Customers', icon: UserRound, to: '/customers', permission: 'customers.view' },
  {
    label: 'Expenses',
    icon: Wallet,
    children: [
      { to: '/expenses', label: 'All expenses', permission: 'expenses.view', isDefault: true },
      { to: '/expenses?tab=categories', label: 'Expense categories', permission: 'expenses.view' },
    ],
  },
  {
    label: 'Reports & Analytics',
    icon: BarChart3,
    children: REPORTS.map((r, i) => ({ to: `/reports?r=${r.key}`, label: r.label, permission: r.permission ?? 'reports.view', isDefault: i === 0 })),
  },
  {
    label: 'Staff & Roles',
    icon: Users,
    children: [
      { to: '/users', label: 'Staff', permission: 'users.view' },
      { to: '/roles', label: 'Roles & permissions', permission: 'roles.view' },
      { to: '/activity', label: 'Activity log', permission: 'audit_logs.view' },
    ],
  },
  {
    label: 'Settings',
    icon: Settings,
    children: [
      ...SETTINGS_SECTIONS.map((t, i) => ({ to: i === 0 ? '/settings' : `/settings?tab=${t.key}`, label: t.label, permission: 'settings.view', isDefault: i === 0 })),
      { to: '/devices', label: 'Printers & scanner' },
    ],
  },
]

/** How well a menu link matches the current URL: -1 = not at all, higher = closer. */
function matchScore(to: string, pathname: string, search: URLSearchParams, isDefault?: boolean): number {
  const [path, query = ''] = to.split('?')
  const exact = pathname === path
  if (!exact && (path === '/' || !pathname.startsWith(`${path}/`))) return -1
  let score = path.length * 10 + (exact ? 5 : 0)
  for (const [k, v] of new URLSearchParams(query)) {
    if (search.get(k) === v) score += 3
    else if (!(isDefault && !search.get(k))) return -1
  }
  return score
}

/** The one menu link that best matches the URL, so /sales/12 lights "All sales" and /sales/return lights "Take a return". */
function useActiveLink(entries: Entry[]) {
  const { pathname, search } = useLocation()
  const params = new URLSearchParams(search)
  let best: string | null = null
  let bestScore = -1
  for (const e of entries) {
    for (const l of e.children ?? (e.to ? [{ to: e.to, label: e.label }] : [])) {
      const s = matchScore(l.to, pathname, params, 'isDefault' in l ? l.isDefault : false)
      if (s > bestScore) {
        best = l.to
        bestScore = s
      }
    }
  }
  return best
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const can = useCan()
  const shopName = useShopName()
  const allowed = (p?: string) => !p || can(p)

  const entries = menu
    .map((e) => (e.children ? { ...e, children: e.children.filter((c) => allowed(c.permission)) } : e))
    .filter((e) => (e.children ? e.children.length > 0 : allowed(e.permission)))
  const active = useActiveLink(entries)
  const [toggled, setToggled] = useState<Record<string, boolean>>({})

  return (
    <nav aria-label="Main" className="side-scope flex h-full flex-col border-r border-slate-200 bg-gradient-to-b from-side-900 to-side-950 text-slate-900 shadow-[12px_0_40px_rgba(0,0,0,0.16)]">
      <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5">
        <div className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-300 text-ink shadow-lg shadow-black/30">
          <Store className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="truncate font-display text-xl leading-tight font-semibold text-brand-500">{shopName}</p>
          <p className="text-[9px] tracking-[0.3em] text-slate-500 uppercase">Shop management</p>
        </div>
      </div>

      <div className="flex-1 space-y-0.5 overflow-y-auto pt-3 pb-2">
        {entries.map((e) => {
          if (!e.children) {
            const on = active === e.to
            return (
              <Link
                key={e.label}
                to={e.to!}
                onClick={onNavigate}
                aria-current={on ? 'page' : undefined}
                className={clsx(
                  'mx-2 flex items-center gap-[9px] rounded-lg border px-2.5 py-2 text-xs font-medium transition-all',
                  on ? 'border-brand-500/35 bg-brand-500/10 text-brand-500 shadow-[inset_3px_0_0_var(--color-brand-500)]' : 'border-transparent text-slate-500 hover:border-slate-200 hover:bg-white/[0.045] hover:text-slate-900',
                )}
              >
                <e.icon className="size-4 shrink-0" />
                {e.label}
              </Link>
            )
          }
          const hasActive = e.children.some((c) => c.to === active)
          const open = toggled[e.label] ?? hasActive
          return (
            <div key={e.label}>
              <button
                type="button"
                onClick={() => setToggled((t) => ({ ...t, [e.label]: !open }))}
                aria-expanded={open}
                className={clsx(
                  'mx-2 flex w-[calc(100%-1rem)] items-center gap-[9px] rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-all',
                  hasActive ? 'border-transparent text-brand-500 hover:bg-white/[0.045]' : 'border-transparent text-slate-500 hover:border-slate-200 hover:bg-white/[0.045] hover:text-slate-900',
                )}
              >
                <e.icon className="size-4 shrink-0" />
                <span className="flex-1">{e.label}</span>
                {open ? <ChevronDown className="size-3 opacity-70" /> : <ChevronRight className="size-3 opacity-70" />}
              </button>
              {open && (
                <div className="mt-0.5 mb-1 space-y-0.5">
                  {e.children.map((c) => {
                    const on = c.to === active
                    return (
                      <Link
                        key={c.to}
                        to={c.to}
                        onClick={onNavigate}
                        aria-current={on ? 'page' : undefined}
                        ref={on ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                        className={clsx(
                          'mx-2 flex items-center gap-1.5 rounded-lg border py-1.5 pr-2.5 pl-[38px] text-[11px] transition-all',
                          on ? 'border-brand-500/35 bg-brand-500/10 text-brand-500 shadow-[inset_3px_0_0_var(--color-brand-500)]' : 'border-transparent text-slate-500 hover:border-slate-200 hover:bg-white/[0.045] hover:text-slate-900',
                        )}
                      >
                        {c.label}
                      </Link>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="border-t border-slate-200 px-4 py-3 text-[11px] text-slate-500">{env.appName} · v1.0</div>
    </nav>
  )
}

function useFullscreen() {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement)
  useEffect(() => {
    const sync = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  const toggle = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})
  return { on, toggle }
}

function UserMenu({ onLogout }: { onLogout: () => void }) {
  const user = useAuth((s) => s.user)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (ev: MouseEvent) => {
      if (!ref.current?.contains(ev.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const initials = (user?.name ?? '?')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-2.5 rounded-lg py-1 pr-2 pl-1 hover:bg-white/[0.045]">
        <span className="flex size-8 items-center justify-center rounded-full bg-raised text-[11px] font-semibold text-brand-500 ring-1 ring-slate-200">{initials}</span>
        <span className="hidden text-left sm:block">
          <span className="block text-xs font-semibold text-slate-900">{user?.name}</span>
          <span className="block text-[11px] text-slate-500">{user?.roles.join(', ')}</span>
        </span>
        <ChevronDown className="size-3.5 text-slate-500" />
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-card py-1 shadow-2xl shadow-black/30 dark:bg-slate-100">
          <div className="border-b border-slate-100 px-4 py-2.5">
            <p className="truncate text-sm font-semibold text-slate-900">{user?.name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
          <button type="button" onClick={onLogout} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[12.5px] text-red-600 hover:bg-red-50">
            <LogOut className="size-4" /> Log out
          </button>
        </div>
      )}
    </div>
  )
}

export function Layout() {
  const [open, setOpen] = useState(false)
  useDocumentTitle()
  const signOut = useAuth((s) => s.signOut)
  const can = useCan()
  const navigate = useNavigate()
  const fullscreen = useFullscreen()
  const [q, setQ] = useState('')

  const logout = async () => {
    try {
      await api.post('auth/logout')
    } catch {
      // The token may already be gone; logging out locally is enough.
    }
    signOut()
    navigate('/login')
  }

  const search = (ev: FormEvent) => {
    ev.preventDefault()
    const term = q.trim()
    if (!term) return
    navigate(`/products?search=${encodeURIComponent(term)}`)
    setQ('')
  }

  return (
    <div className="relative flex h-dvh overflow-hidden">
      <aside className="relative z-20 hidden w-[248px] shrink-0 lg:block">
        <Sidebar />
      </aside>

      {open && (
        <div className="fixed inset-0 z-30 lg:hidden">
          <div className="absolute inset-0 bg-[#021526]/70" onClick={() => setOpen(false)} />
          <aside className="relative h-full w-72 shadow-xl">
            <button type="button" onClick={() => setOpen(false)} className="absolute top-4 right-3 z-10 p-1 text-slate-500" aria-label="Close menu">
              <X className="size-5" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* z-30: the blur makes the bar its own layer, and its menus must sit above the page. */}
        <header className="topbar relative z-30 flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4 lg:h-16 lg:px-7">
          <button type="button" onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-500 hover:text-brand-500 lg:hidden" aria-label="Open menu">
            <Menu className="size-5" />
          </button>
          {can('products.view') ? (
            <form onSubmit={search} role="search" className="flex h-9 w-full max-w-md items-center gap-2 rounded-xl border border-slate-300 bg-field px-3 text-slate-500 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] focus-within:border-brand-500 focus-within:ring-[3px] focus-within:ring-brand-500/10">
              <Search className="size-4 shrink-0" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search products by name, SKU or barcode…"
                aria-label="Search products"
                className="min-w-0 flex-1 bg-transparent text-[12.5px] text-slate-900 outline-none placeholder:text-slate-500"
              />
            </form>
          ) : (
            <div className="flex-1" />
          )}
          <div className="ml-auto flex items-center gap-2">
            {can('pos.access') && (
              <Link to="/pos" className="hidden h-9 items-center gap-1.5 rounded-lg bg-gradient-to-br from-brand-500 to-brand-400 px-[13px] text-[12.5px] font-semibold text-ink shadow-[0_5px_15px_rgba(195,153,107,0.2)] hover:opacity-90 md:flex">
                <ShoppingCart className="size-4" /> Open POS
              </Link>
            )}
            <button
              type="button"
              onClick={fullscreen.toggle}
              className="flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white/[0.045] hover:text-brand-500"
              aria-label={fullscreen.on ? 'Exit full screen' : 'Full screen'}
            >
              {fullscreen.on ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
            </button>
            <ThemeToggle />
            <UserMenu onLogout={logout} />
          </div>
        </header>
        <main className="relative flex-1 overflow-y-auto px-4 py-6 lg:px-8 lg:py-7">
          <div className="mx-auto max-w-[1440px]">
            <Suspense fallback={<div className="py-24 text-center text-sm text-slate-500">Loading…</div>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  )
}
