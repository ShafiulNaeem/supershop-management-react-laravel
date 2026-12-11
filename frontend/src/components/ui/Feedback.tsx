import clsx from 'clsx'
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { useToasts, type ToastKind } from '@/stores/toast'

const toastStyle: Record<ToastKind, { icon: ReactNode; ring: string }> = {
  success: { icon: <CheckCircle2 className="size-5 text-brand-600" />, ring: 'ring-brand-200' },
  error: { icon: <XCircle className="size-5 text-red-600" />, ring: 'ring-red-200' },
  warning: { icon: <AlertTriangle className="size-5 text-amber-500" />, ring: 'ring-amber-200' },
  info: { icon: <Info className="size-5 text-blue-600" />, ring: 'ring-blue-200' },
}

export function Toaster() {
  const { toasts, dismiss } = useToasts()
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={clsx('pointer-events-auto flex items-start gap-3 rounded-xl bg-card p-4 shadow-lg ring-1', toastStyle[t.kind].ring)}
        >
          {toastStyle[t.kind].icon}
          <p className="flex-1 text-sm text-slate-700">{t.message}</p>
          <button type="button" onClick={() => dismiss(t.id)} className="text-slate-400 hover:text-slate-600" aria-label="Dismiss">
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  )
}

type Tone = 'green' | 'grey' | 'amber' | 'red' | 'blue'

/** HMS .pill tones: a 15% wash of the colour, the colour as text, and a faint matching edge. */
const badgeTone: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-600 border-emerald-600/15',
  blue: 'bg-blue-50 text-blue-600 border-blue-600/15',
  amber: 'bg-amber-50 text-amber-600 border-amber-600/15',
  grey: 'bg-slate-100 text-slate-500 border-slate-500/15',
  red: 'bg-red-50 text-red-600 border-red-600/15',
}

export function Badge({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={clsx('inline-flex items-center rounded-[20px] border px-[9px] py-[3px] text-[10px] font-semibold whitespace-nowrap', badgeTone[tone])}>
      {children}
    </span>
  )
}

export function StatusBadge({ active }: { active: boolean }) {
  return (
    <Badge tone={active ? 'green' : 'grey'}>{active ? 'Active' : 'Off'}</Badge>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-slate-200/70 pb-4">
      <div className="relative pl-3.5">
        <span className="absolute top-0 bottom-0 left-0 w-1 rounded-full bg-gradient-to-b from-brand-400 to-brand-500/20" aria-hidden="true" />
        <h1 className="text-[28px] leading-tight tracking-[0.01em] text-slate-900 lg:text-[32px]">{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-[11px] leading-relaxed text-slate-500 lg:text-xs">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={clsx('surface relative rounded-[15px] border border-slate-200', className)}>{children}</div>
}

export function EmptyState({ icon, title, message, action }: { icon: ReactNode; title: string; message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-brand-50 text-brand-600">{icon}</div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

type StatTone = 'brand' | 'green' | 'amber' | 'red' | 'blue' | 'purple' | 'slate'

/** Colour of the big number (and its faint icon). Brand is gold, green is for money in. */
const statTone: Record<StatTone, string> = {
  brand: 'text-brand-500',
  green: 'text-emerald-600',
  blue: 'text-blue-600',
  amber: 'text-amber-600',
  purple: 'text-violet-600',
  red: 'text-red-600',
  slate: 'text-slate-900',
}

/** One number with a plain label, for summaries above lists and on the dashboard. The icon sits on a coloured tile. */
export function StatCard({ label, value, hint, icon, tone = 'brand' }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: StatTone }) {
  return (
    // HMS Kpi: tiny spaced label, a large Cormorant figure in the tone's colour, the corner glow.
    // HMS Kpi: tiny spaced label, a large Cormorant figure in the tone's colour, the corner glow.
    <div className="surface kpi-glow relative overflow-hidden rounded-[15px] border border-slate-200 p-[17px] transition hover:-translate-y-px">
      <div className="flex items-center justify-between gap-2 text-[9px] font-semibold tracking-[1.4px] text-slate-500 uppercase">
        <span className="truncate">{label}</span>
        {icon && <span className={clsx('opacity-70 [&_svg]:size-3.5', statTone[tone])}>{icon}</span>}
      </div>
      <p className={clsx('mt-1.5 truncate font-display text-[28px] leading-none font-medium lining-nums', statTone[tone])}>{value}</p>
      {hint && <p className="mt-1.5 truncate text-[11px] text-slate-500">{hint}</p>}
    </div>
  )
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">{children}</div>
}

/** Tabs that live in the URL (?tab=), so refresh keeps the view. */
export function Tabs({ tabs, value, onChange }: { tabs: { value: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-5 flex gap-6 overflow-x-auto border-b border-slate-200" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={clsx(
            '-mb-px border-b-2 px-0.5 pb-3 text-sm font-medium whitespace-nowrap transition-colors',
            value === t.value ? 'border-brand-500 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}
