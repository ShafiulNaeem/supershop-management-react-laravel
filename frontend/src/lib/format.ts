import { useAuth } from '@/stores/auth'
import type { Settings } from '@/lib/types'

function groupThousands(value: string, separator: string): string {
  const [int, frac] = value.split('.')
  const negative = int.startsWith('-')
  const digits = negative ? int.slice(1) : int
  const grouped = separator ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator) : digits
  return (negative ? '-' : '') + grouped + (frac !== undefined ? '.' + frac : '')
}

/** Money shown the way the shop chose in Settings: symbol position, separator, decimals. */
export function formatMoney(value: string | number | null | undefined, settings: Settings | null): string {
  if (value === null || value === undefined || value === '') return '—'
  const decimals = settings?.decimal.price_decimals ?? 2
  const symbol = settings?.currency.symbol ?? '৳'
  const separator = settings?.currency.thousand_separator ?? ','
  const amount = groupThousands(Number(value).toFixed(decimals), separator)
  return settings?.currency.position === 'after' ? `${amount} ${symbol}` : `${symbol} ${amount}`
}

export function formatQty(value: string | number | null | undefined, settings: Settings | null): string {
  if (value === null || value === undefined || value === '') return '—'
  const decimals = settings?.decimal.qty_decimals ?? 2
  // Whole quantities read better without trailing zeros: "12" not "12.00".
  const n = Number(value)
  return Number.isInteger(n) ? String(n) : n.toFixed(decimals)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export function formatDate(iso: string | null | undefined, settings: Settings | null, withTime = false): string {
  if (!iso) return '—'
  const tz = settings?.datetime.timezone ?? 'Asia/Dhaka'
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  )
  const { day, month, year } = parts
  const date = (() => {
    switch (settings?.datetime.date_format ?? 'DD/MM/YYYY') {
      case 'MM/DD/YYYY':
        return `${month}/${day}/${year}`
      case 'YYYY-MM-DD':
        return `${year}-${month}-${day}`
      case 'DD-MM-YYYY':
        return `${day}-${month}-${year}`
      case 'DD MMM YYYY':
        return `${day} ${MONTHS.at(Number(month) - 1)} ${year}`
      default:
        return `${day}/${month}/${year}`
    }
  })()
  if (!withTime) return date
  const h = Number(parts.hour)
  const time =
    settings?.datetime.time_format === '24'
      ? `${parts.hour}:${parts.minute}`
      : `${h % 12 || 12}:${parts.minute} ${h < 12 ? 'AM' : 'PM'}`
  return `${date}, ${time}`
}

/** Hook form: formatters bound to the current shop settings. */
export function useFormat() {
  const settings = useAuth((s) => s.settings)
  return {
    money: (v: string | number | null | undefined) => formatMoney(v, settings),
    qty: (v: string | number | null | undefined) => formatQty(v, settings),
    date: (v: string | null | undefined, withTime = false) => formatDate(v, settings, withTime),
  }
}
