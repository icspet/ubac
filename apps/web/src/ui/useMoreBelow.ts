import { useEffect, useState } from 'react'

/**
 * Whether a scrolling element has something under what it shows. Give `ref` to the element: what
 * grows is its children, those that come later too. `scrolls` is true while it holds more than it
 * shows, wherever it is.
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
    const watch = () => {
      resized.observe(element)
      for (const child of element.children) resized.observe(child)
    }
    watch()
    const changed = new MutationObserver(watch)
    changed.observe(element, { childList: true })
    element.addEventListener('scroll', check, { passive: true })
    return () => {
      resized.disconnect()
      changed.disconnect()
      element.removeEventListener('scroll', check)
    }
  }, [element])

  return { ref, more, scrolls }
}
