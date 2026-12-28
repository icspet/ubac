import type { ReactNode } from 'react'
import { MoreBelow } from './MoreBelow'
import { useMoreBelow } from './useMoreBelow'

/** The part of a legend that scrolls where it is short of room, and says that it goes on. */
export function LegendBox({ children }: { children: ReactNode }) {
  const { ref, more, scrolls } = useMoreBelow()
  return (
    <div className="legend__box">
      {/* A keyboard scrolls it, in Safari too: then it has a name. */}
      <div
        className="legend__scroll"
        ref={ref}
        {...(scrolls && { tabIndex: 0, role: 'group', 'aria-label': 'Legend text' })}
      >
        <div className="legend__content">{children}</div>
      </div>
      {more && <MoreBelow />}
    </div>
  )
}
