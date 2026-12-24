import { useEffect, useState } from 'react'

/**
 * Whether a scrolling element has something under what it shows. Give `ref` to the element: its
 * first child is what grows.
 */
export function useMoreBelow() {
  const [element, ref] = useState<HTMLElement | null>(null)
  const [more, setMore] = useState(false)

  useEffect(() => {
    if (!element) {
      setMore(false)
      return
    }
    const check = () => setMore(element.scrollHeight - element.scrollTop - element.clientHeight > 1)
    const resized = new ResizeObserver(check)
    resized.observe(element)
    if (element.firstElementChild) resized.observe(element.firstElementChild)
    element.addEventListener('scroll', check, { passive: true })
    return () => {
      resized.disconnect()
      element.removeEventListener('scroll', check)
    }
  }, [element])

  return { ref, more }
}
