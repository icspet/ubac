import { type PointerEvent, useLayoutEffect, useRef, useState } from 'react'
import { clampPanel, loadPanelWidth, PANEL_MIN, panelMax, savePanelWidth } from './panelWidth'

/** What an arrow key moves it by. */
const STEP = 20

/** The right edge of the panel of a computer, dragged to make it wider. Two clicks put it back. */
export function PanelEdge() {
  const [width, setWidth] = useState(loadPanelWidth)
  const drag = useRef<{ x: number; from: number } | null>(null)
  const max = panelMax(window.innerWidth)
  // A narrow window does not lose what was chosen in a wide one.
  const now = clampPanel(width, window.innerWidth)

  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--panel-chosen', `${width}px`)
  }, [width])

  const choose = (next: number) => {
    const chosen = clampPanel(next, window.innerWidth)
    setWidth(chosen)
    savePanelWidth(chosen)
  }
  const end = () => {
    if (drag.current) savePanelWidth(now)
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
        setWidth(clampPanel(drag.current.from + event.clientX - drag.current.x, window.innerWidth))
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
