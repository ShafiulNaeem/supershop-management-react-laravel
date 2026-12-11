import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '@/lib/api'
import { env } from '@/lib/env'
import { useAuth } from '@/stores/auth'

/** The public company name and logo (for screens shown before sign-in). */
export function useBranding() {
  return useBrandingWhen(true)
}

/**
 * The shop's name as set in Settings → Company; "Super Shop" (VITE_APP_NAME) when none is set.
 * Signed-in screens read it from the loaded settings, the login page from the public branding call.
 */
export function useShopName(): string {
  const fromSettings = useAuth((s) => s.settings?.company.name?.trim())
  const signedIn = useAuth((s) => !!s.settings)
  const branding = useBrandingWhen(!signedIn)
  return fromSettings || branding?.name || env.appName
}

function useBrandingWhen(enabled: boolean) {
  return useQuery({
    queryKey: ['branding'],
    queryFn: async () => (await api.get<{ data: { name: string | null; logo: string | null } }>('branding')).data.data,
    staleTime: 5 * 60_000,
    enabled,
  }).data
}

/** Keeps the browser tab title as "<page> · <shop>" (or just the shop name). */
export function useDocumentTitle(page?: string) {
  const shop = useShopName()
  useEffect(() => {
    document.title = page ? `${page} · ${shop}` : shop
  }, [page, shop])
}
