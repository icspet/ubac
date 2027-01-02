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

/** The one of them with the keyboard: out of the page it loses it, and has it back in its new place. */
let focused: HTMLElement | null = null

/** Where they are now. */
export function LineButtons() {
  const { lineButtons } = useContext(SheetTabContext)
  const place = useCallback(
    (slot: HTMLElement | null) => {
      if (!lineButtons) return
      const active = document.activeElement
      if (active instanceof HTMLElement && lineButtons.contains(active)) focused = active
      if (!slot) return
      slot.append(lineButtons)
      focused?.focus({ preventScroll: true })
      focused = null
    },
    [lineButtons],
  )
  return <div className="line-buttons__slot" ref={place} />
}
