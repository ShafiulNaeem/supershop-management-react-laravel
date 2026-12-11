import { useSyncExternalStore } from 'react'

/** Light or dark look. Saved in this browser; index.html applies it before the app loads, so there is no flash. */
export type Theme = 'light' | 'dark'

const KEY = 'theme'
const listeners = new Set<() => void>()

function read(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

export function setTheme(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark')
  try {
    localStorage.setItem(KEY, t)
  } catch {
    // Private mode: the choice just isn't remembered.
  }
  listeners.forEach((l) => l())
}

export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    read,
  )
  return [theme, () => setTheme(theme === 'dark' ? 'light' : 'dark')]
}
