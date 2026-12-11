/**
 * Build-time settings from frontend/.env (see .env.example). Every value has a default,
 * so the app also works with no .env at all (same-server setup).
 */
const trim = (v: string) => v.replace(/\/+$/, '')

export const env = {
  appName: import.meta.env.VITE_APP_NAME || 'Super Shop',
  apiUrl: trim(import.meta.env.VITE_API_URL || '/api/v1'),
  storageUrl: trim(import.meta.env.VITE_STORAGE_URL || '/storage'),
}

/** Origin of the API server ('' when it is the same server as the frontend). */
const apiOrigin = /^https?:\/\//.test(env.apiUrl) ? new URL(env.apiUrl).origin : ''

/** A path the API returned (e.g. a signed download link "/api/v1/exports/…") as a usable URL. */
export function backendUrl(path: string): string {
  if (/^https?:\/\//.test(path)) return path
  return apiOrigin + (path.startsWith('/') ? path : `/${path}`)
}

/** Public URL of an uploaded file stored on the backend's "public" disk, e.g. "logos/a.png". */
export function storageUrl(file: string): string {
  return `${env.storageUrl}/${file.replace(/^\/+/, '')}`
}

/** Absolute version of storageUrl, for pages printed from a separate frame (receipts). */
export function absoluteStorageUrl(file: string): string {
  const url = storageUrl(file)
  return /^https?:\/\//.test(url) ? url : `${location.origin}${url}`
}
