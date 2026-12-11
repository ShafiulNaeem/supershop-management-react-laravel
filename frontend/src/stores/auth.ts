import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { SessionUser, Settings } from '@/lib/types'

interface Session {
  user: SessionUser
  permissions: string[]
  settings: Settings
}

interface AuthState {
  token: string | null
  user: SessionUser | null
  permissions: string[]
  settings: Settings | null
  signIn: (token: string, session: Session) => void
  setSession: (session: Session) => void
  setSettings: (settings: Settings) => void
  signOut: () => void
}

export const useAuth = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      permissions: [],
      settings: null,
      signIn: (token, s) => set({ token, user: s.user, permissions: s.permissions, settings: s.settings }),
      setSession: (s) => set({ user: s.user, permissions: s.permissions, settings: s.settings }),
      setSettings: (settings) => set({ settings }),
      signOut: () => set({ token: null, user: null, permissions: [], settings: null }),
    }),
    { name: 'supershop-auth' },
  ),
)

/** True when the logged-in user has any of the given permissions. */
export function useCan() {
  const permissions = useAuth((s) => s.permissions)
  return (...names: string[]) => names.some((n) => permissions.includes(n))
}
