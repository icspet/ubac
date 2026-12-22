import { type MapViewId, mapViews } from '@ubac/map-engine'
import { useCallback, useEffect, useRef, useState } from 'react'

interface Props {
  value: MapViewId
  onChange: (view: MapViewId) => void
}

/** A hard-edged ramp of the view's colours: tells the views apart without an icon each. */
function Swatch({ colours }: { colours: readonly string[] }) {
  const stops = colours.map(
    (colour, i) => `${colour} ${(i * 100) / colours.length}% ${((i + 1) * 100) / colours.length}%`,
  )
  return (
    <span
      className="view-picker__swatch"
      style={{ background: `linear-gradient(90deg, ${stops.join(', ')})` }}
      aria-hidden="true"
    />
  )
}

/** The button shows the view that is on; it opens the list of views. */
export function MapViewPicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const active = mapViews.find((view) => view.id === value) ?? mapViews[0]

  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
    const onOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    // The point readout also listens for Escape, on the window: this one is for the list only.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close()
    }
    // A press or a Tab that lands elsewhere closes the list.
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])

  return (
    <div ref={root} className="view-picker">
      <button
        ref={button}
        type="button"
        className="view-picker__button surface"
        aria-label={`Map view: ${active.label}`}
        aria-expanded={open}
        aria-controls="view-picker-list"
        onClick={() => setOpen(!open)}
      >
        <Swatch colours={active.swatch} />
        {active.label}
      </button>
      <fieldset id="view-picker-list" className="view-picker__list surface" hidden={!open}>
        <legend className="visually-hidden">Map view</legend>
        {mapViews.map((view) => (
          <button
            key={view.id}
            type="button"
            className="view-picker__option"
            aria-pressed={view.id === value}
            onClick={() => {
              onChange(view.id)
              close()
            }}
          >
            <Swatch colours={view.swatch} />
            {view.label}
          </button>
        ))}
      </fieldset>
    </div>
  )
}
