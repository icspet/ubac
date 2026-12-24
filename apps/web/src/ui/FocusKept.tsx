import { type ReactNode, useLayoutEffect, useRef } from 'react'

/** Tells when what it holds is taken away with the focus inside, as an answer too old is. */
export function FocusKept({ onLost, children }: { onLost: () => void; children: ReactNode }) {
  const held = useRef<HTMLSpanElement>(null)
  const lost = useRef(onLost)
  lost.current = onLost
  useLayoutEffect(() => {
    const element = held.current
    return () => {
      if (element?.contains(document.activeElement)) lost.current()
    }
  }, [])
  return (
    <span className="focus-kept" ref={held}>
      {children}
    </span>
  )
}
