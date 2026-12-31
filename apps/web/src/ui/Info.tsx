import { canHover } from '@ubac/map-engine'
import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Icon } from './Icon'
import { useEscape } from './useEscape'

/** Long enough to cross from the button to its text, which has links. */
const LEAVE_MS = 200

/**
 * An "i" that shows the details of a panel: under the mouse, or with a tap or a key, as the map
 * credit does. The text opens over the map or the panel, so no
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

  const leaving = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(leaving.current), [])
  /** The mouse is over the button or its text. */
  const hovered = useRef(false)
  const hover = {
    onPointerEnter: (event: PointerEvent) => {
      if (!canHover(event.nativeEvent)) return
      hovered.current = true
      window.clearTimeout(leaving.current)
      setOpen(true)
    },
    onPointerLeave: (event: PointerEvent) => {
      if (!canHover(event.nativeEvent)) return
      hovered.current = false
      leaving.current = window.setTimeout(() => {
        // Someone is on one of its links with the keyboard.
        if (!panel.current?.contains(document.activeElement)) setOpen(false)
      }, LEAVE_MS)
    },
  }
  // The mouse has opened it already: a click out of habit must not close it. A key, which has no
  // `detail`, does.
  const press = (event: MouseEvent) => setOpen((hovered.current && event.detail > 0) || !open)

  // A tap anywhere else closes it. On the map it does no more: no point is added or read under it.
  useEffect(() => {
    if (!open) return
    const outside = (event: globalThis.MouseEvent) => {
      const at = event.target as Element
      // Not a key pressed on another button, whose `detail` is 0, nor a mouse, which closes it by
      // leaving.
      if (event.detail === 0 || canHover(event)) return
      if (button.current?.contains(at) || panel.current?.contains(at)) return
      setOpen(false)
      if (at.closest('.maplibregl-canvas-container')) event.stopPropagation()
    }
    document.addEventListener('click', outside, { capture: true })
    return () => document.removeEventListener('click', outside, { capture: true })
  }, [open])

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
        onClick={press}
        {...hover}
      >
        <Icon name="info" />
      </button>
      <div id={id} ref={panel} className="info__panel raised" hidden={!open} {...hover}>
        {children}
      </div>
    </>
  )
}
