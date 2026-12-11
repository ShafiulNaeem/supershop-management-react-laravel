import axios, { AxiosError } from 'axios'
import { backendUrl, env } from '@/lib/env'
import { useAuth } from '@/stores/auth'

export const api = axios.create({
  baseURL: env.apiUrl,
  headers: { Accept: 'application/json' },
})

api.interceptors.request.use((config) => {
  const token = useAuth.getState().token
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (r) => r,
  (error: AxiosError) => {
    // Token expired, revoked, or the account was turned off: back to the login screen.
    if (error.response?.status === 401 && useAuth.getState().token) {
      useAuth.getState().signOut()
    }
    return Promise.reject(error)
  },
)

export interface ApiErrorBody {
  message?: string
  errors?: Record<string, string[]>
}

/** A message a shop worker can act on, for any failed request. */
export function errorMessage(error: unknown): string {
  if (error instanceof AxiosError) {
    if (!error.response) return 'Cannot reach the server. Check that it is running and your network is on.'
    const body = error.response.data as ApiErrorBody | undefined
    if (error.response.status === 403) return body?.message || 'You do not have permission to do this.'
    if (error.response.status === 422 && body?.errors) return 'Please fix the highlighted fields.'
    if (body?.message) return body.message
  }
  return 'Something went wrong. Please try again.'
}

/** Field errors from a 422 response, first message per field. */
export function fieldErrors(error: unknown): Record<string, string> {
  if (error instanceof AxiosError && error.response?.status === 422) {
    const errors = (error.response.data as ApiErrorBody)?.errors ?? {}
    return Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, v[0]]))
  }
  return {}
}

export interface ExportFile {
  id: number
  title: string
  file_name: string
  format: 'xlsx' | 'pdf' | 'csv'
  size: number
  rows: number
  created_at: string
  download_url: string
}

/** Let the browser download a stored file from its signed link (no auth header needed). */
export function openDownload(file: Pick<ExportFile, 'download_url' | 'file_name'>) {
  const a = document.createElement('a')
  a.href = backendUrl(file.download_url)
  a.download = file.file_name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

/**
 * CMN-03: the server builds the file with the current search and filters and stores it;
 * then the browser downloads it from the returned link.
 */
export async function downloadExport(path: string, params: Record<string, string>): Promise<ExportFile> {
  const res = await api.get<{ message: string; data: ExportFile }>(path, { params })
  openDownload(res.data.data)
  return res.data.data
}
