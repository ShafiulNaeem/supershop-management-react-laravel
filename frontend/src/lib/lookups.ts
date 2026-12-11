import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import type { Unit } from '@/lib/types'

type Option = { id: number; name: string; category_id?: number }

/** Active categories, subcategories and units for dropdowns. */
export function useLookups(enabled = true) {
  const categories = useQuery({
    queryKey: ['categories', 'all'],
    queryFn: async () => (await api.get<{ data: Option[] }>('categories', { params: { all: 1 } })).data.data,
    enabled,
  })
  const subcategories = useQuery({
    queryKey: ['subcategories', 'all'],
    queryFn: async () => (await api.get<{ data: Option[] }>('subcategories', { params: { all: 1 } })).data.data,
    enabled,
  })
  const units = useQuery({
    queryKey: ['units', 'all'],
    queryFn: async () => (await api.get<{ data: Unit[] }>('units', { params: { all: 1 } })).data.data,
    enabled,
  })
  return { categories: categories.data ?? [], subcategories: subcategories.data ?? [], units: units.data ?? [] }
}
