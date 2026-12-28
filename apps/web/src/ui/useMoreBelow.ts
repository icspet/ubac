import { useEffect, useState } from 'react'

/**
 * Whether a scrolling element has something under what it shows. Give `ref` to the element: its
 * first child is what grows. `scrolls` is true while it holds more than it shows, wherever it is.
 */
export function useMoreBelow() {
  const [element, ref] = useState<HTMLElement | null>(null)
  const [more, setMore] = useState(false)
  const [scrolls, setScrolls] = useState(false)

  useEffect(() => {
    if (!element) {
      setMore(false)
      setScrolls(false)
      return
    }
    const check = () => {
      setMore(element.scrollHeight - element.scrollTop - element.clientHeight > 1)
      setScrolls(element.scrollHeight - element.clientHeight > 1)
    }
    const resized = new ResizeObserver(check)
    resized.observe(element)
    if (element.firstElementChild) resized.observe(element.firstElementChild)
    element.addEventListener('scroll', check, { passive: true })
    return () => {
      resized.disconnect()
      element.removeEventListener('scroll', check)
    }
  }, [element])

  return { ref, more, scrolls }
}
