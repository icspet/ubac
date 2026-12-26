import { CONTOUR_MIN_ZOOM, type MapViewId, mapViews } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import { useEscape } from './useEscape'

interface Props {
  value: MapViewId
  onChange: (view: MapViewId) => void
  /** A view that cannot be picked for now. */
  unavailable?: MapViewId | undefined
  /** Not a view: it goes with any of them. */
  contours: boolean
  /** Some of the lines could not be read. */
  contoursFailed: boolean
  onContours: (on: boolean) => void
  map: MapLibreMap | null
}

/** The button shows the view that is on; it opens the list of views. */
export function MapViewPicker({
  value,
  onChange,
  unavailable,
  contours,
  contoursFailed,
  onContours,
  map,
}: Props) {
  const [open, setOpen] = useState(false)
  // Too far out for the contour lines to be drawn: the switch says what to do.
  const [far, setFar] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const active = mapViews.find((view) => view.id === value) ?? mapViews[0]

  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus()
  }, [])

  useLayoutEffect(() => {
    if (!map || !open) return
    const read = () => setFar(map.getZoom() < CONTOUR_MIN_ZOOM)
    read()
    map.on('zoomend', read)
    return () => {
      map.off('zoomend', read)
    }
  }, [map, open])

  useEffect(() => {
    if (!open) return
    root.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
    const onOutside = (event: Event) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    // A press or a Tab that lands elsewhere closes the list.
    document.addEventListener('pointerdown', onOutside)
    document.addEventListener('focusin', onOutside)
    return () => {
      document.removeEventListener('pointerdown', onOutside)
      document.removeEventListener('focusin', onOutside)
    }
  }, [open])

  // The point readout also listens for Escape, on the window: this one is for the list only.
  useEscape(open, (event) => {
    event.stopPropagation()
    close()
  })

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
        <Icon name={active.id} filled />
        {/* Every name takes the same cell, so the button is as wide as the longest one and
            nothing beside it moves. The others are painted by CSS only, so they are not text. */}
        <span className="view-picker__names">
          {mapViews.map((view) =>
            view.id === active.id ? (
              <span key={view.id}>{view.label}</span>
            ) : (
              <span key={view.id} data-other={view.label} aria-hidden="true" />
            ),
          )}
        </span>
        <Icon name="chevron" />
      </button>
      <div id="view-picker-list" className="view-picker__list surface" hidden={!open}>
        <fieldset className="view-picker__views">
          <legend className="visually-hidden">Map view</legend>
          {mapViews.map((view) => (
            <button
              key={view.id}
              type="button"
              className="view-picker__option"
              aria-pressed={view.id === value}
              // Not `disabled`, which would take it out of the keyboard's way unsaid.
              aria-disabled={view.id === unavailable || undefined}
              onClick={() => {
                if (view.id === unavailable) return
                onChange(view.id)
                close()
              }}
            >
              <Icon name={view.id} filled={view.id === value} />
              {view.label}
            </button>
          ))}
        </fieldset>
        <button
          type="button"
          role="switch"
          aria-checked={contours}
          className="view-picker__option view-picker__switch"
          onClick={() => onContours(!contours)}
        >
          <Icon name="contours" filled={contours} />
          <span className="view-picker__label">
            Contour lines
            {far ? <small>Zoom in</small> : contoursFailed && <small>Some are missing</small>}
          </span>
          <span className="view-picker__knob" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
