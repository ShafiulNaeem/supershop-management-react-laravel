import { useState } from 'react'

const OPEN_KEY = 'pos.showProducts'

/** Whether the product grid is shown; the counter remembers it. */
export function useCatalogOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) !== '0')
  const toggle = () =>
    setOpen((o) => {
      localStorage.setItem(OPEN_KEY, o ? '0' : '1')
      return !o
    })
  return [open, toggle]
}
