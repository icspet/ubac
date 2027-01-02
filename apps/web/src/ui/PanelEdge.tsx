import { type PointerEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { clampPanel, loadPanelWidth, PANEL_MIN, panelMax, savePanelWidth } from './panelWidth'

/** What an arrow key moves it by. */
const STEP = 20

/** Each tab draws an edge of its own, and a browser can refuse to keep the width. */
let kept: number | null = null

const onResize = (changed: () => void) => {
  window.addEventListener('resize', changed)
  return () => window.removeEventListener('resize', changed)
}

/** The right edge of the panel of a computer, dragged to make it wider. Two clicks put it back. */
export function PanelEdge() {
  const [width, setWidth] = useState(() => kept ?? loadPanelWidth())
  const drag = useRef<{ x: number; from: number; to?: number } | null>(null)
  const room = useSyncExternalStore(onResize, () => window.innerWidth)
  const max = panelMax(room)
  // A narrow window does not lose what was chosen in a wide one.
  const now = clampPanel(width, room)

  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--panel-chosen', `${width}px`)
  }, [width])

  const choose = (next: number) => {
    kept = clampPanel(next, room)
    setWidth(kept)
    savePanelWidth(kept)
  }
  const end = () => {
    // A press that moves nothing is not a choice.
    if (drag.current?.to !== undefined) choose(drag.current.to)
    drag.current = null
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a rule is no control, and this one is moved
    <div
      role="separator"
      className="panel-edge"
      aria-label="Width of the panel"
      aria-orientation="vertical"
      aria-valuemin={PANEL_MIN}
      aria-valuemax={max}
      aria-valuenow={now}
      tabIndex={0}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { x: event.clientX, from: now }
      }}
      onPointerMove={(event) => {
        if (!drag.current) return
        const by = event.clientX - drag.current.x
        if (by === 0 && drag.current.to === undefined) return
        drag.current.to = clampPanel(drag.current.from + by, room)
        setWidth(drag.current.to)
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => choose(PANEL_MIN)}
      onKeyDown={(event) => {
        const to = {
          ArrowLeft: now - STEP,
          ArrowRight: now + STEP,
          Home: PANEL_MIN,
          End: max,
        }[event.key]
        if (to === undefined) return
        event.preventDefault()
        choose(to)
      }}
    />
  )
}
