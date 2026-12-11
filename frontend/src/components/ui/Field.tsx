import clsx from 'clsx'
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from 'react'
import { useAuth } from '@/stores/auth'
import { Select, type SelectProps } from './Select'
import { useId } from 'react'

// HMS form controls: 36px, 12.5px text, 8px corners, the gold line, a faint inner shadow, gold on focus.
const control =
  'block w-full rounded-lg border bg-field px-2.5 py-2 text-[12.5px] text-slate-900 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] placeholder:text-slate-500 transition-[border-color,box-shadow] focus:outline-none focus:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60'

/** Number fields whose label names money get the shop's currency symbol in front, e.g. ৳. */
const MONEY_LABEL = /price|amount|cost|paid now|opening (due|cash|balance)|minimum bill|maximum discount|due limit|discount from supplier|transport|cash counted|closing cash/i

function controlClass(error?: string) {
  return clsx(
    control,
    error ? 'border-red-500 focus:border-red-500 focus:ring-red-500/15' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-500/10',
  )
}

interface FieldProps {
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: (id: string, className: string) => ReactNode
}

/** Label on top, the control, then a plain hint or the error in red. */
export function Field({ label, hint, error, required, children }: FieldProps) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[11px] text-slate-500">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </label>
      {children(id, controlClass(error))}
      {error ? (
        <p className="mt-1 text-[11px] text-red-600">{error}</p>
      ) : (
        hint && <p className="mt-1 text-[11px] text-slate-500">{hint}</p>
      )}
    </div>
  )
}

type Common = { label: string; hint?: string; error?: string }

type TextInputProps = Common &
  Omit<InputHTMLAttributes<HTMLInputElement>, 'prefix'> & {
    /** An icon inside the box on the left. */
    icon?: ReactNode
    /** Short text inside the box on the left, e.g. a currency symbol. Money fields get one by themselves. */
    prefix?: string
  }

export function TextInput({ label, hint, error, required, icon, prefix, ...rest }: TextInputProps) {
  const symbol = useAuth((s) => s.settings?.currency.symbol) ?? '৳'
  const lead = prefix ?? (rest.type === 'number' && MONEY_LABEL.test(label) && !/%|percent/i.test(label) ? symbol : undefined)
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(id, cls) => (
        <div className="relative">
          {(icon || lead) && (
            <span className="pointer-events-none absolute inset-y-0 left-0 flex w-9 items-center justify-center text-sm font-semibold text-slate-500 [&_svg]:size-4">
              {icon ?? lead}
            </span>
          )}
          <input id={id} className={clsx(cls, 'h-9', (icon || lead) && 'pl-9')} required={required} {...rest} />
        </div>
      )}
    </Field>
  )
}

export function TextArea({ label, hint, error, required, ...rest }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(id, cls) => <textarea id={id} rows={3} className={cls} required={required} {...rest} />}
    </Field>
  )
}

/** A labelled, searchable dropdown; takes <option> children like a native <select>. */
export function SelectInput({ label, hint, error, required, children, ...rest }: Common & SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(id) => (
        <Select id={id} required={required} className={clsx(error && 'border-red-500!')} {...rest}>
          {children}
        </Select>
      )}
    </Field>
  )
}

/** An on/off switch with a sentence that says what "on" means. */
export function Switch({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string
  description?: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <label className={clsx('flex items-start justify-between gap-4', disabled ? 'opacity-60' : 'cursor-pointer')}>
      <span>
        <span className="block text-[12.5px] font-medium text-slate-900">{label}</span>
        {description && <span className="block text-[11px] text-slate-500">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={clsx(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors',
          checked ? 'bg-gradient-to-r from-brand-500 to-brand-400' : 'bg-slate-300',
        )}
      >
        <span
          className={clsx(
            'inline-block size-5 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-5' : 'translate-x-0.5',
          )}
        />
      </button>
    </label>
  )
}
