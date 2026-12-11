import { useState } from 'react'

export interface BarDatum {
  key: string
  /** Short axis label, e.g. "11" or "Dec". */
  label: string
  value: number
  /** Full text for the tooltip. */
  tooltip: string
}

/**
 * One-series column chart (brand colour). Thin columns grow from one baseline, 4px rounded tops,
 * hairline gridlines, hover tooltip on a full-height hit area. The numbers also appear in the
 * table next to every chart, so the chart is never the only way to read them.
 */
export function BarChart({ data, height = 180, format, ariaLabel }: { data: BarDatum[]; height?: number; format: (n: number) => string; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(0, ...data.map((d) => d.value))
  const nice = niceMax(max)
  const peak = data.findIndex((d) => d.value === max && max > 0)
  const every = Math.ceil(data.length / 12)

  return (
    <div className="relative" role="img" aria-label={ariaLabel}>
      <div className="flex" style={{ height }}>
        {/* y axis labels */}
        <div className="relative w-14 shrink-0 text-right text-[11px] text-slate-400">
          {[1, 0.5, 0].map((f) => (
            <span key={f} className="absolute right-2 -translate-y-1/2" style={{ top: `${(1 - f) * 100}%` }}>
              {nice ? compact(nice * f) : ''}
            </span>
          ))}
        </div>
        <div className="relative flex-1">
          {[0, 0.5, 1].map((f) => (
            <div key={f} className="absolute inset-x-0 border-t border-slate-100" style={{ top: `${f * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end gap-0.5">
            {data.map((d, i) => (
              <div
                key={d.key}
                className="relative flex h-full flex-1 items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              >
                {hover === i && <div className="absolute inset-0 rounded-md bg-slate-100/70" />}
                <div
                  className={`relative w-full rounded-t bg-brand-500 ${data.length <= 12 ? 'max-w-12' : 'max-w-6'}`}
                  style={{ height: nice ? `${(d.value / nice) * 100}%` : 0, minHeight: d.value > 0 ? 2 : 0 }}
                />
                {i === peak && hover === null && (
                  <span className="absolute -translate-y-1 text-[11px] font-medium whitespace-nowrap text-slate-600" style={{ bottom: `${(d.value / nice) * 100}%` }}>
                    {compact(d.value)}
                  </span>
                )}
              </div>
            ))}
          </div>
          {hover !== null && (
            <div
              className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg bg-slate-900 px-3 py-2 text-xs whitespace-nowrap text-slate-50 shadow-lg"
              style={{ left: `${((hover + 0.5) / data.length) * 100}%`, top: -8, transform: 'translate(-50%, -100%)' }}
            >
              <p className="font-medium">{data[hover].tooltip}</p>
              <p className="font-semibold text-brand-300">{format(data[hover].value)}</p>
            </div>
          )}
        </div>
      </div>
      <div className="ml-14 flex gap-0.5 pt-1.5 text-[11px] text-slate-400">
        {data.map((d, i) => (
          <span key={d.key} className="flex-1 text-center">{i % every === 0 ? d.label : ''}</span>
        ))}
      </div>
    </div>
  )
}

function niceMax(v: number) {
  if (v <= 0) return 0
  const p = 10 ** Math.floor(Math.log10(v))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p
}

function compact(n: number) {
  if (n >= 1_00_00_000) return `${+(n / 1_00_00_000).toFixed(1)}cr`
  if (n >= 1_00_000) return `${+(n / 1_00_000).toFixed(1)}L`
  if (n >= 1000) return `${+(n / 1000).toFixed(1)}k`
  return String(Math.round(n * 100) / 100)
}
