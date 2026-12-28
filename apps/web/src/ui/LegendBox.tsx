import type { ReactNode } from 'react'
import { MoreBelow } from './MoreBelow'
import { useMoreBelow } from './useMoreBelow'

/** The part of a legend that scrolls where it is short of room, and says that it goes on. */
export function LegendBox({ children }: { children: ReactNode }) {
  const { ref, more, scrolls } = useMoreBelow()
  return (
    <div className="legend__box">
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a keyboard scrolls it, in Safari too. */}
      <div className="legend__scroll" ref={ref} tabIndex={scrolls ? 0 : undefined}>
        <div className="legend__content">{children}</div>
      </div>
      {more && <MoreBelow />}
    </div>
  )
}
