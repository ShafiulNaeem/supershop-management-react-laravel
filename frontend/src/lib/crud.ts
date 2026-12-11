import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, errorMessage, fieldErrors } from '@/lib/api'
import { toast } from '@/stores/toast'

interface SaveResponse {
  message: string
  warnings?: string[]
  data: unknown
}

/**
 * Create, update and delete for one module, with the toasts and list refresh every screen needs.
 * `errors` holds the field messages from the last failed save.
 */
export function useCrud(endpoint: string, alsoRefresh: string[] = []) {
  const qc = useQueryClient()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const refresh = () => [endpoint, ...alsoRefresh].forEach((key) => qc.invalidateQueries({ queryKey: [key] }))

  const save = useMutation({
    mutationFn: async ({ id, body }: { id?: number; body: object | FormData }) => {
      if (body instanceof FormData) {
        // PHP only reads multipart bodies on POST, so updates with a file go to POST /{id}.
        const url = id ? `${endpoint}/${id}` : endpoint
        return (await api.post<SaveResponse>(url, body)).data
      }
      return (id ? await api.put<SaveResponse>(`${endpoint}/${id}`, body) : await api.post<SaveResponse>(endpoint, body)).data
    },
    onMutate: () => setErrors({}),
    onSuccess: (res) => {
      toast.success(res.message)
      res.warnings?.forEach((w) => toast.warning(w))
      refresh()
    },
    onError: (e) => {
      setErrors(fieldErrors(e))
      toast.error(errorMessage(e))
    },
  })

  const remove = useMutation({
    mutationFn: async (id: number) => (await api.delete<{ message: string }>(`${endpoint}/${id}`)).data,
    onSuccess: (res) => {
      toast.success(res.message)
      refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return { save, remove, errors, setErrors }
}
