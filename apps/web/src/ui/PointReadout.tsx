import { browserDemDeps, createPointReader, type PointReading, readoutZoom } from '@ubac/map-engine'
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'

interface Props {
  map: MapLibreMap | null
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

const readPoint = createPointReader(browserDemDeps())
const canHover = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches

const elevationFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })

export function PointReadout({ map }: Props) {
  const [target, setTarget] = useState<Target | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [zoom, setZoom] = useState(0)
  const anchor = useRef<HTMLDivElement>(null)
  const card = useRef<HTMLDivElement>(null)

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
    const onClick = (e: MapMouseEvent) => {
      clearHover()
      setTarget({ lng: e.lngLat.lng, lat: e.lngLat.lat, pinned: true })
    }

    map.on('click', onClick)
    map.on('movestart', clearHover)
    if (hover) {
      map.on('mousemove', onMove)
      map.getCanvas().addEventListener('mouseleave', clearHover)
    }
    return () => {
      window.clearTimeout(timer)
      map.off('click', onClick)
      map.off('movestart', clearHover)
      map.off('mousemove', onMove)
      map.getCanvas().removeEventListener('mouseleave', clearHover)
    }
  }, [map])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTarget(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // A pinned reading follows the DEM zoom the slope layer paints at.
  useEffect(() => {
    if (!map) return
    const update = () => setZoom(readoutZoom(map.getZoom()))
    update()
    map.on('zoomend', update)
    return () => {
      map.off('zoomend', update)
    }
  }, [map])

  // Sample the DEM for the current target. A newer target abandons an older read.
  useEffect(() => {
    if (!map || !target) {
      setShown(null)
      return
    }
    const abort = new AbortController()
    readPoint(target.lng, target.lat, zoom, abort.signal).then((reading) => {
      if (!abort.signal.aborted) setShown({ target, reading })
    })
    return () => abort.abort()
  }, [map, target, zoom])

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

  if (!shown) return null
  const { reading, target: at } = shown

  return (
    <div className="readout" ref={anchor}>
      <span className="readout__mark" aria-hidden="true" />
      <div className="readout__place" ref={card}>
        <section
          className="readout__card surface"
          data-pinned={at.pinned}
          aria-label="Point readout"
          aria-live={at.pinned ? 'polite' : undefined}
        >
          {reading ? (
            <dl className="readout__figures">
              <div>
                <dt>Elevation</dt>
                <dd>{elevationFormat.format(reading.elevation)} m</dd>
              </div>
              <div>
                <dt>Slope</dt>
                <dd>{reading.slope.toFixed(1)}°</dd>
              </div>
            </dl>
          ) : (
            <p className="readout__empty">No data</p>
          )}
          {at.pinned && (
            <button
              type="button"
              className="readout__close"
              aria-label="Close point readout"
              onClick={() => setTarget(null)}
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
  )
}
