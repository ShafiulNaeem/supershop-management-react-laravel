import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

/** What gets a tooltip: anything with data-tip, and icon-only buttons/links named by aria-label. */
const SELECTOR = '[data-tip], button[aria-label]:not([role="combobox"]), a[aria-label]'

interface Tip {
  text: string
  x: number
  y: number
  below: boolean
}

function tipFor(el: Element | null): { el: HTMLElement; text: string } | null {
  const target = el?.closest<HTMLElement>(SELECTOR)
  if (!target) return null
  const text = target.dataset.tip ?? target.getAttribute('aria-label') ?? ''
  // A button that already shows the same words needs no tooltip.
  if (!target.dataset.tip && target.textContent?.trim()) return null
  return text ? { el: target, text } : null
}

/**
 * One tooltip layer for the whole app (mounted once). Hover or keyboard-focus an icon button and its
 * name appears above it (below it near the top of the screen). No per-button wiring needed.
 */
export function TooltipLayer() {
  const [tip, setTip] = useState<Tip | null>(null)

  useEffect(() => {
    let current: HTMLElement | null = null
    let timer: number | undefined

    const show = (e: Event) => {
      const found = tipFor(e.target as Element)
      if (!found) return
      if (found.el === current) return
      current = found.el
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const r = found.el.getBoundingClientRect()
        const below = r.top < 44
        setTip({ text: found.text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below })
      }, e.type === 'focusin' ? 0 : 250)
    }
    const hide = (e: Event) => {
      if (!current) return
      const to = (e as MouseEvent).relatedTarget as Node | null
      if (e.type === 'mouseout' && to && current.contains(to)) return
      current = null
      window.clearTimeout(timer)
      setTip(null)
    }
    const clear = () => {
      current = null
      window.clearTimeout(timer)
      setTip(null)
    }

    document.addEventListener('mouseover', show)
    document.addEventListener('focusin', show)
    document.addEventListener('mouseout', hide)
    document.addEventListener('focusout', hide)
    document.addEventListener('mousedown', clear)
    window.addEventListener('scroll', clear, true)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('mouseover', show)
      document.removeEventListener('focusin', show)
      document.removeEventListener('mouseout', hide)
      document.removeEventListener('focusout', hide)
      document.removeEventListener('mousedown', clear)
      window.removeEventListener('scroll', clear, true)
    }
  }, [])

  if (!tip) return null
  return createPortal(
    <div
      role="tooltip"
      className="pointer-events-none fixed z-[200] max-w-72 rounded-lg bg-slate-900 px-2.5 py-1.5 text-center text-xs font-medium text-slate-50 shadow-lg"
      style={{ left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.below ? '0' : '-100%'})` }}
    >
      <span className={tip.text.length > 40 ? 'block w-max max-w-64 whitespace-normal' : 'whitespace-nowrap'}>{tip.text}</span>
      <span
        className="absolute left-1/2 size-2 -translate-x-1/2 rotate-45 bg-slate-900"
        style={tip.below ? { top: -4 } : { bottom: -4 }}
      />
    </div>,
    document.body,
  )
}
