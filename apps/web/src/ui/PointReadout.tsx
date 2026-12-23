import {
  browserPointReader,
  formatAspect,
  formatReadingElevation,
  formatSlope,
  type PointReading,
  pointMoved,
  readoutAnnouncement,
} from '@ubac/map-engine'
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'

interface Props {
  map: MapLibreMap | null
  /** Says which way the ground faces too: part of the terrain filter. */
  aspect?: boolean
}

interface Target {
  lng: number
  lat: number
  pinned: boolean
}

interface Shown {
  target: Target
  /** Undefined means the archive has no data for this point. */
  reading: PointReading | undefined
}

const HOVER_INTERVAL_MS = 80
/** Gap between the point and the card, so the card never covers it. */
const GAP = 20
const EDGE = 8

// Always the z13 DEM, whatever the map zoom, so the degrees fall in the class painted there.
const readPoint = browserPointReader()
const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches

export function PointReadout({ map, aspect = false }: Props) {
  const [target, setTarget] = useState<Target | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const anchor = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  // The tapped pixel, kept until the camera moves, so the point can be resolved again once
  // the terrain under it has loaded in detail.
  const tapped = useRef<{ x: number; y: number } | null>(null)
  const focusOnShow = useRef(false)

  const dismiss = () => {
    // Give focus back to the map if it sat in the card, or it would fall to the page.
    if (card.current?.contains(document.activeElement)) map?.getCanvas().focus()
    tapped.current = null
    setTarget(null)
  }

  // Tap or click pins a point. On a mouse, hovering previews one until it is pinned.
  useEffect(() => {
    if (!map) return
    const hover = canHover()
    let timer: number | undefined
    let latest: MapMouseEvent | undefined

    const flush = () => {
      timer = undefined
      const e = latest
      if (!e) return
      setTarget((t) => (t?.pinned ? t : { lng: e.lngLat.lng, lat: e.lngLat.lat, pinned: false }))
    }
    const onMove = (e: MapMouseEvent) => {
      if (e.originalEvent.buttons !== 0) return
      latest = e
      if (timer === undefined) timer = window.setTimeout(flush, HOVER_INTERVAL_MS)
    }
    const clearHover = () => {
      latest = undefined
      window.clearTimeout(timer)
      timer = undefined
      setTarget((t) => (t?.pinned ? t : null))
    }
    const onMoveStart = () => {
      tapped.current = null
      clearHover()
    }
    const onClick = (e: MapMouseEvent) => {
      clearHover()
      tapped.current = map.isMoving() ? null : { x: e.point.x, y: e.point.y }
      focusOnShow.current = true
      setTarget({ lng: e.lngLat.lng, lat: e.lngLat.lat, pinned: true })
    }

    // Enter on the focused map pins its centre, so the keyboard can read a point too.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      clearHover()
      tapped.current = null
      focusOnShow.current = true
      const c = map.getCenter()
      setTarget({ lng: c.lng, lat: c.lat, pinned: true })
    }
    // With coarse relief the tap may have landed on the wrong ground. When the view settles,
    // resolve the same pixel again and move the point if it differs.
    const onIdle = () => {
      const px = tapped.current
      if (!px) return
      const p = map.unproject([px.x, px.y])
      setTarget((t) =>
        t?.pinned && pointMoved(t, p) ? { lng: p.lng, lat: p.lat, pinned: true } : t,
      )
    }

    map.on('click', onClick)
    map.on('idle', onIdle)
    map.on('movestart', onMoveStart)
    map.getCanvas().addEventListener('keydown', onKey)
    if (hover) {
      map.on('mousemove', onMove)
      map.getCanvas().addEventListener('mouseleave', clearHover)
    }
    return () => {
      window.clearTimeout(timer)
      map.off('click', onClick)
      map.off('idle', onIdle)
      map.off('movestart', onMoveStart)
      map.getCanvas().removeEventListener('keydown', onKey)
      map.off('mousemove', onMove)
      map.getCanvas().removeEventListener('mouseleave', clearHover)
    }
  }, [map])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Sample the DEM for the current target. A newer target abandons an older read.
  useEffect(() => {
    if (!map || !target) {
      setShown(null)
      return
    }
    const abort = new AbortController()
    readPoint(target.lng, target.lat, abort.signal).then((reading) => {
      if (!abort.signal.aborted) setShown({ target, reading })
    })
    return () => abort.abort()
  }, [map, target])

  // Follow the map without a React render per frame.
  useEffect(() => {
    if (!map || !shown) return
    const { lng, lat } = shown.target
    const place = () => {
      const a = anchor.current
      const c = card.current
      if (!a || !c) return
      const p = map.project([lng, lat])
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const cw = c.offsetWidth
      const ch = c.offsetHeight
      const below = p.y - GAP - ch < EDGE
      const left = Math.min(Math.max(p.x - cw / 2, EDGE), Math.max(EDGE, w - cw - EDGE))
      const top = below ? p.y + GAP : p.y - GAP - ch
      a.style.transform = `translate(${p.x}px, ${p.y}px)`
      a.dataset.visible = p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h ? 'true' : 'false'
      c.style.transform = `translate(${left - p.x}px, ${top - p.y}px)`
      c.style.setProperty('--readout-origin', `${p.x - left}px ${below ? '0' : '100%'}`)
    }
    place()
    map.on('move', place)
    return () => {
      map.off('move', place)
    }
  }, [map, shown])

  // A pinned point moves focus to the close button once its figures are there.
  useEffect(() => {
    if (shown?.target.pinned && focusOnShow.current) {
      focusOnShow.current = false
      closeButton.current?.focus({ preventScroll: true })
    }
  }, [shown])

  // One region that is always in the page, so a screen reader hears its text change.
  const facing = aspect && shown?.reading ? ` Aspect ${formatAspect(shown.reading.aspect)}.` : ''
  const announcement = shown?.target.pinned ? readoutAnnouncement(shown.reading) + facing : ''
  const live = (
    <div className="visually-hidden" role="status" data-readout-status>
      {announcement}
    </div>
  )

  if (!shown) return live
  const { reading, target: at } = shown

  return (
    <>
      {live}
      <div className="readout" ref={anchor}>
        <span className="readout__mark" aria-hidden="true" />
        <div className="readout__place" ref={card}>
          <section
            className="readout__card surface"
            data-pinned={at.pinned}
            aria-label="Point readout"
          >
            {reading ? (
              <dl className="readout__figures">
                <div>
                  <dt>Elevation</dt>
                  <dd>{formatReadingElevation(reading.elevation)}</dd>
                </div>
                <div>
                  <dt>Slope</dt>
                  <dd>{formatSlope(reading.slope)}°</dd>
                </div>
                {aspect && (
                  <div>
                    <dt>Aspect</dt>
                    <dd>{formatAspect(reading.aspect)}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="readout__empty">No data</p>
            )}
            {at.pinned && (
              <button
                type="button"
                className="readout__close"
                ref={closeButton}
                aria-label="Close point readout"
                onClick={dismiss}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path
                    d="M3 3l10 10M13 3L3 13"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    fill="none"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            )}
          </section>
        </div>
      </div>
    </>
  )
}
