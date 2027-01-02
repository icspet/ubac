import { useCallback, useContext, useState } from 'react'
import { SheetTabContext } from './SheetTabs'

/**
 * The element of the buttons that draw and open a line. They are in the top row of a phone and in
 * the line's tab of a computer: one element goes from place to place, so that a file being read or
 * a question asked goes on.
 */
export function useLineButtons() {
  const [host] = useState(() => {
    const element = document.createElement('div')
    element.className = 'line-buttons'
    return element
  })
  return host
}

/** Where they are now. */
export function LineButtons() {
  const { lineButtons } = useContext(SheetTabContext)
  const place = useCallback(
    (slot: HTMLElement | null) => {
      if (lineButtons) slot?.append(lineButtons)
    },
    [lineButtons],
  )
  return <div className="line-buttons__slot" ref={place} />
}
