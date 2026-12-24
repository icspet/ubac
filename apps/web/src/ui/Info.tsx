import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { useEscape } from './useEscape'

/**
 * An "i" that shows the details of a panel. The text opens over the map or the panel, so no
 * button moves. The "i" of the map credit is the same drawing.
 */
export function Info({
  label,
  children,
  place,
}: {
  label: string
  children: ReactNode
  /** Puts the open text somewhere else than the stylesheet does. */
  place?: (panel: HTMLElement, button: HTMLElement) => void
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (open && panel.current && button.current) place?.(panel.current, button.current)
  }, [open, place])

  // On the document, so that this Escape is not also the point readout's, on the window.
  useEscape(open, (event) => {
    // Already taken: the search list closes with it, or another "i".
    if (event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    button.current?.focus()
  })

  return (
    <>
      <button
        type="button"
        ref={button}
        className="info__button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Icon name="info" />
      </button>
      <div id={id} ref={panel} className="info__panel" hidden={!open}>
        {children}
      </div>
    </>
  )
}
