import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { PaymentMethod } from '@/lib/types'
import { useAuth } from '@/stores/auth'

/** Payment methods the shop set up in Settings → POS (PAY-01). */
export function usePaymentMethods(): PaymentMethod[] {
  return useAuth((s) => s.settings?.pos?.payment_methods) ?? [{ key: 'cash', label: 'Cash', needs_reference: false }]
}

export function methodLabel(methods: PaymentMethod[], key: string | null | undefined): string {
  if (!key) return '—'
  if (key === 'due') return 'Due'
  return methods.find((m) => m.key === key)?.label ?? key
}

type Option = { id: number; name: string; company?: string | null; balance?: string }

export function useSuppliers(enabled = true) {
  return useQuery({
    queryKey: ['suppliers', 'all'],
    queryFn: async () => (await api.get<{ data: Option[] }>('suppliers', { params: { all: 1 } })).data.data,
    enabled,
  }).data ?? []
}

export function useExpenseCategories(enabled = true) {
  return useQuery({
    queryKey: ['expense-categories', 'all'],
    queryFn: async () => (await api.get<{ data: Option[] }>('expense-categories', { params: { all: 1 } })).data.data,
    enabled,
  }).data ?? []
}

export function useStaffOptions(enabled = true) {
  return useQuery({
    queryKey: ['users', 'options'],
    queryFn: async () => (await api.get<{ data: { id: number; name: string }[] }>('users', { params: { per_page: 100 } })).data.data,
    enabled,
  }).data ?? []
}

/** Today in the shop's timezone as YYYY-MM-DD (for date inputs). */
export function todayISO(): string {
  const tz = useAuth.getState().settings?.datetime.timezone ?? 'Asia/Dhaka'
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

export function monthStartISO(): string {
  return todayISO().slice(0, 8) + '01'
}

/** A date value from the API (ISO, possibly UTC) as YYYY-MM-DD in the shop timezone. */
export function toDateInput(iso: string | null | undefined): string {
  if (!iso) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  const tz = useAuth.getState().settings?.datetime.timezone ?? 'Asia/Dhaka'
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}
