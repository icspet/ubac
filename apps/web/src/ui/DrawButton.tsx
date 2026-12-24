import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

export const DRAW_ID = 'draw-line'

interface Props {
  /** Draw mode is on. */
  pressed: boolean
  /** A GPX is open: there is one line at a time, so drawing asks before it takes it away. */
  replaces: boolean
  onDraw: () => Promise<void>
}

export function DrawButton({ pressed, replaces, onDraw }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const [asking, setAsking] = useState(false)
  const [failed, setFailed] = useState(false)
  const shown = asking && replaces

  useEffect(() => {
    if (shown) keep.current?.focus()
  }, [shown])

  // The GPX went while the question was up: it is not asked of the next one.
  useEffect(() => {
    if (!replaces) setAsking(false)
  }, [replaces])

  const draw = () => {
    setAsking(false)
    setFailed(false)
    button.current?.focus()
    onDraw().catch((error: unknown) => {
      // The code of the line panel did not load: nothing of a line is in this error.
      console.error('Cannot load the drawing code:', error)
      setFailed(true)
    })
  }

  const dismiss = () => {
    setAsking(false)
    button.current?.focus()
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        id={DRAW_ID}
        className="draw-line surface"
        aria-label="Draw"
        aria-pressed={pressed}
        onClick={() => (replaces ? setAsking(true) : draw())}
      >
        <Icon name="draw" filled={pressed} />
        <span className="button-label">Draw</span>
      </button>
      <div className="track-message">
        {shown && (
          <div
            className="track-message__card track-message__card--ask surface"
            role="alertdialog"
            aria-label="Replace the open GPX"
            aria-describedby="replace-gpx"
            onKeyDown={(event) => event.key === 'Escape' && dismiss()}
          >
            <p id="replace-gpx">Drawing removes the open GPX.</p>
            <button type="button" className="track-message__dismiss" onClick={draw}>
              Remove and draw
            </button>
            <button ref={keep} type="button" className="track-message__dismiss" onClick={dismiss}>
              Keep GPX
            </button>
          </div>
        )}
        {failed && (
          <div className="track-message__card surface" role="alert">
            <p>Drawing could not be loaded.</p>
            <button
              type="button"
              className="track-message__dismiss"
              onClick={() => setFailed(false)}
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </>
  )
}
