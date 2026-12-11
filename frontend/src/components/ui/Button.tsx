import clsx from 'clsx'
import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost'

const styles: Record<Variant, string> = {
  // HMS .btn.g: gold gradient, navy text.
  primary: 'border border-transparent bg-gradient-to-br from-brand-500 to-brand-400 text-ink shadow-[0_5px_15px_rgba(195,153,107,0.2)] hover:opacity-90',
  // HMS .btn: navy3 with the gold line; turns gold on hover.
  secondary:
    'border border-slate-200 bg-raised text-slate-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_3px_9px_rgba(0,0,0,0.12)] hover:not-disabled:-translate-y-px hover:not-disabled:border-brand-500 hover:not-disabled:text-brand-500',
  // HMS .btn.dn: outlined red.
  danger: 'border border-red-500/40 bg-raised text-red-600 hover:not-disabled:border-red-500 hover:not-disabled:-translate-y-px',
  ghost: 'border border-transparent text-slate-500 hover:border-slate-200 hover:bg-white/[0.045] hover:text-slate-900',
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md'
  loading?: boolean
  icon?: ReactNode
}

export function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...rest }: Props) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold whitespace-nowrap transition-all active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-4',
        size === 'sm' ? 'min-h-7 px-[9px] py-[5px] text-[11px] [&_svg]:size-3.5' : 'min-h-9 px-[13px] py-2 text-[12.5px]',
        styles[variant],
        className,
      )}
    >
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

type IconTone = 'brand' | 'blue' | 'red' | 'slate'

const iconTones: Record<IconTone, string> = {
  brand: 'bg-brand-50 text-brand-700 hover:bg-brand-100',
  blue: 'bg-blue-50 text-blue-700 hover:bg-blue-100',
  red: 'bg-red-50 text-red-600 hover:bg-red-100',
  slate: 'bg-slate-100 text-slate-600 hover:bg-slate-200',
}

/** A square icon-only button; `label` is read by screen readers and shown as a tooltip on hover/focus. */
/** When `blockedReason` is set the button stays hoverable (so the tooltip can explain why) but does nothing. */
export function IconButton({ icon, label, tone = 'brand', loading, blockedReason, className, disabled, onClick, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { icon: ReactNode; label: string; tone?: IconTone; loading?: boolean; blockedReason?: string | null }) {
  const blocked = !!blockedReason
  return (
    <button
      type="button"
      {...rest}
      aria-label={blocked ? `${label} — not possible: ${blockedReason}` : label}
      aria-disabled={blocked || undefined}
      data-tip={blocked ? `${label}: ${blockedReason}` : undefined}
      disabled={disabled || loading}
      onClick={blocked ? (e) => e.preventDefault() : onClick}
      className={clsx(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4',
        blocked ? 'cursor-not-allowed bg-slate-50 text-slate-300' : iconTones[tone],
        className,
      )}
    >
      {loading ? <Loader2 className="animate-spin" /> : icon}
    </button>
  )
}
