import clsx from 'clsx'
import { Check, ChevronDown, Search } from 'lucide-react'
import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SelectHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

function textOf(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

/** Reads <option> children (also inside fragments, arrays and <optgroup>) into a plain list. */
function optionsFromChildren(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = []
  const walk = (nodes: ReactNode) =>
    Children.forEach(nodes, (child) => {
      if (!isValidElement(child)) return
      const el = child as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean }>
      if (el.type === 'option') {
        const label = textOf(el.props.children)
        out.push({ value: el.props.value === undefined ? label : String(el.props.value), label, disabled: el.props.disabled })
      } else {
        walk(el.props.children)
      }
    })
  walk(children)
  return out
}

type NativeProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange' | 'value' | 'children'>

export interface SelectProps extends NativeProps {
  value?: string | number | null
  /** Same shape as a native select's change event, so `e.target.value` keeps working. */
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void
  /** Either pass `options`, or <option> children like a native <select>. */
  options?: SelectOption[]
  children?: ReactNode
  /** Extra classes for the closed box. */
  className?: string
  /** The search box shows by default; pass false for tiny fixed lists. */
  searchable?: boolean
  /** Words before the chosen option in the closed box, e.g. "Sort: ". */
  prefix?: string
}

/**
 * A searchable dropdown (Select2-style) that drops in for <select>: click or press Enter/Space/↓ to open,
 * type to filter, ↑/↓ to move, Enter to pick, Esc to close. The list is drawn in a portal so modals and
 * cards with hidden overflow never cut it off.
 */
export function Select({ value, onChange, options, children, className, searchable, prefix, id, name, disabled, required, ...rest }: SelectProps) {
  const opts = useMemo(() => options ?? optionsFromChildren(children), [options, children])
  const current = value === null || value === undefined ? '' : String(value)
  const selected = opts.find((o) => o.value === current)
  const placeholder = opts.find((o) => o.value === '')

  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const withSearch = searchable ?? true

  const q = query.trim().toLowerCase()
  const shown = q ? opts.filter((o) => o.label.toLowerCase().includes(q)) : opts

  const place = () => {
    const r = buttonRef.current?.getBoundingClientRect()
    if (!r) return
    const below = window.innerHeight - r.bottom
    const width = Math.min(Math.max(r.width, 260), window.innerWidth - 16)
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
    setPos({ left, top: below < 300 && r.top > below ? r.top - 4 : r.bottom + 4, width, up: below < 300 && r.top > below })
  }

  const openList = () => {
    if (disabled) return
    place()
    setQuery('')
    setActive(Math.max(0, opts.findIndex((o) => o.value === current)))
    setOpen(true)
  }

  const close = (focusButton = true) => {
    setOpen(false)
    if (focusButton) buttonRef.current?.focus()
  }

  const pick = (o: SelectOption) => {
    if (o.disabled) return
    close()
    if (o.value === current) return
    const target = { value: o.value, name: name ?? '' }
    onChange?.({ target, currentTarget: target } as unknown as ChangeEvent<HTMLSelectElement>)
  }

  // Close on a click outside; follow the box when the page scrolls or resizes.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false)
    }
    const onMove = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return
      place()
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
    }
  }, [open])

  // Keep the highlighted row visible.
  useLayoutEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const move = (step: number) => {
    if (shown.length === 0) return
    let i = active
    for (let n = 0; n < shown.length; n++) {
      i = (i + step + shown.length) % shown.length
      if (!shown[i].disabled) break
    }
    setActive(i)
  }

  const onPanelKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      move(1)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      move(-1)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (shown[active]) pick(shown[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
    } else if (e.key === 'Tab') {
      close(false)
    }
  }

  const onButtonKey = (e: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault()
      openList()
    }
  }

  return (
    <>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-required={required}
        aria-label={rest['aria-label']}
        title={rest.title}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onButtonKey}
        className={clsx(
          'flex h-9 w-full items-center gap-2 rounded-lg border bg-field px-2.5 text-left text-[12.5px] text-slate-900 shadow-[inset_0_1px_2px_rgba(0,0,0,0.12)] transition-[border-color,box-shadow] focus:outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-60',
          open ? 'border-brand-500 ring-[3px] ring-brand-500/10' : 'border-slate-300 focus-visible:border-brand-500 focus-visible:ring-brand-500/10',
          className,
        )}
      >
        <span className={clsx('min-w-0 flex-1 truncate', selected && selected.value !== '' ? 'text-current' : 'text-slate-500')}>
          {prefix}
          {selected ? selected.label : placeholder?.label || 'Choose…'}
        </span>
        <ChevronDown className={clsx('size-4 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {name && <input type="hidden" name={name} value={current} />}

      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            onKeyDown={onPanelKey}
            className="fixed z-[100] overflow-hidden rounded-xl border border-slate-200 bg-card shadow-2xl shadow-black/30 dark:bg-slate-100"
            style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
          >
            {withSearch ? (
              <div className="border-b border-slate-100 p-2">
                <div className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 px-2.5 focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-100">
                  <Search className="size-4 shrink-0 text-slate-400" />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value)
                      setActive(0)
                    }}
                    placeholder="Type to search…"
                    aria-label="Search options"
                    aria-controls={listId}
                    aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
                    className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-slate-400"
                  />
                </div>
              </div>
            ) : (
              // Without a search box the list itself takes the keyboard.
              <input autoFocus readOnly aria-label="Options" className="sr-only" aria-controls={listId} aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined} />
            )}
            <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto p-1">
              {shown.length === 0 && <li className="px-3 py-6 text-center text-sm text-slate-500">Nothing matches “{query}”</li>}
              {shown.map((o, i) => {
                const isSel = o.value === current
                return (
                  <li
                    key={`${o.value}-${i}`}
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={isSel}
                    aria-disabled={o.disabled}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(o)}
                    className={clsx(
                      'flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm',
                      o.disabled ? 'cursor-not-allowed text-slate-300' : i === active ? 'bg-brand-50 text-brand-900' : 'text-slate-700',
                      o.value === '' && 'text-slate-500',
                    )}
                  >
                    <span className="flex-1 truncate">{o.label}</span>
                    {isSel && <Check className="size-4 shrink-0 text-brand-600" />}
                  </li>
                )
              })}
            </ul>
          </div>,
          document.body,
        )}
    </>
  )
}
