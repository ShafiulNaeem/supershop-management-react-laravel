import { useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'

/** List state lives in the URL, so refresh and shared links keep the same view (CMN-06). */
export function useListParams() {
  const [params, setParams] = useSearchParams()
  const get = (k: string) => params.get(k) ?? ''
  const set = useCallback(
    (updates: Record<string, string>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev)
          for (const [k, v] of Object.entries(updates)) {
            if (v) next.set(k, v)
            else next.delete(k)
          }
          if (!('page' in updates)) next.delete('page') // a new search or filter starts at page 1
          return next
        },
        { replace: true },
      ),
    [setParams],
  )
  return { params, get, set }
}

export const statusOptions = [
  { value: '1', label: 'Active only' },
  { value: '0', label: 'Turned off only' },
]
