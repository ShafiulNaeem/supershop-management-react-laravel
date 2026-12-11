import clsx from 'clsx'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/lib/theme'

/** Moon / sun button that switches between the light and dark look. */
export function ThemeToggle({ className }: { className?: string }) {
  const [theme, toggle] = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={clsx('flex size-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white/[0.045] hover:text-brand-500', className)}
    >
      {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
    </button>
  )
}
