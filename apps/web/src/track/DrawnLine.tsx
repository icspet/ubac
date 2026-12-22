import {
  addPoint,
  clear,
  drawnLines,
  EMPTY_DRAWING,
  movePoint,
  showTrack,
  type TrackPosition,
  undo,
} from '@ubac/map-engine/track'
import { type Map as MapLibreMap, type MapMouseEvent, Marker } from 'maplibre-gl'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { TrackPanel } from './TrackPanel'

/** How often the figures and charts follow a point that is being dragged. */
const PREVIEW_MS = 150
const HANDLE = 'draw-point'

interface Props {
  map: MapLibreMap | null
  /** Draw mode: taps add points and the points can be dragged. */
  drawing: boolean
  onDone: () => void
  onRemove: () => void
  onFail: () => void
}

/**
 * A line drawn by hand. Its points live in this component's state and nowhere else (FR-006). The
 * map is never moved: the line grows where the user is looking.
 */
export function DrawnLine({ map, drawing, onDone, onRemove, onFail }: Props) {
  const [line, setLine] = useState(EMPTY_DRAWING)
  // Where the points are while one is being dragged.
  const [preview, setPreview] = useState<TrackPosition[] | null>(null)
  const points = preview ?? line.points
  const track = useMemo(() => ({ name: null, lines: drawnLines(points), uphill: null }), [points])

  const add = useCallback((at: TrackPosition) => setLine((now) => addPoint(now, at)), [])

  // One point is not a line: nothing of it stays once the mode is left.
  useEffect(() => {
    if (!drawing && line.points.length < 2) onRemove()
  }, [drawing, line, onRemove])

  // A tap adds a point. MapLibre fires no click at the end of a drag, so moving the map adds none.
  useEffect(() => {
    if (!map || !drawing) return
    const onClick = (event: MapMouseEvent) => {
      const on = event.originalEvent.target as Element | null
      if (on?.closest?.(`.${HANDLE}`)) return
      add([event.lngLat.lng, event.lngLat.lat])
    }
    // Two quick taps are two points, not a zoom.
    const zooms = map.doubleClickZoom.isEnabled()
    map.doubleClickZoom.disable()
    const canvas = map.getCanvas()
    canvas.classList.add('maplibregl-canvas--drawing')
    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
      canvas.classList.remove('maplibregl-canvas--drawing')
      if (zooms) map.doubleClickZoom.enable()
    }
  }, [map, drawing, add])

  // A handle on each point, by mouse or by finger. While one moves, the line is written to the
  // map at once and React hears of it only now and then.
  useEffect(() => {
    if (!map || !drawing) return
    const abort = new AbortController()
    // Ends the drag under way, if there is one.
    let end = () => {}
    const release = () => end()
    // MapLibre ends a drag only over the map: a button let go over a panel would leave the point
    // stuck to the mouse.
    window.addEventListener('mouseup', release)
    const markers = line.points.map((point, index) => {
      const element = document.createElement('div')
      element.className = HANDLE
      const marker = new Marker({ element, draggable: true })
        .setLngLat([point[0], point[1]])
        .addTo(map)
      const moved = (): TrackPosition => {
        const { lng, lat } = marker.getLngLat()
        return [lng, lat]
      }
      let last = 0
      const drop = () => {
        end = () => {}
        const to = moved()
        setPreview(null)
        setLine((now) => movePoint(now, index, to))
      }
      marker.on('drag', () => {
        end = drop
        const next = line.points.with(index, moved())
        // Not logged: the error may quote the places of the line.
        showTrack(map, drawnLines(next), abort.signal).catch(() => {
          if (!abort.signal.aborted) onFail()
        })
        if (performance.now() - last < PREVIEW_MS) return
        last = performance.now()
        setPreview(next)
      })
      marker.on('dragend', release)
      return marker
    })
    return () => {
      abort.abort()
      window.removeEventListener('mouseup', release)
      for (const marker of markers) marker.remove()
      setPreview(null)
    }
  }, [map, drawing, line, onFail])

  const addCentre = () => {
    if (!map) return
    const { lng, lat } = map.getCenter()
    add([lng, lat])
  }

  const tools = drawing && (
    <div className="draw-tools">
      <button type="button" className="draw-tools__button draw-tools__centre" onClick={addCentre}>
        Add centre
      </button>
      <button
        type="button"
        className="draw-tools__button"
        disabled={line.past.length === 0}
        onClick={() => setLine(undo)}
      >
        Undo
      </button>
      <button
        type="button"
        className="draw-tools__button"
        disabled={line.points.length === 0}
        onClick={() => setLine(clear)}
      >
        Clear
      </button>
      <button type="button" className="draw-tools__button" onClick={onDone}>
        Done
      </button>
    </div>
  )

  return (
    <>
      {/* Where "Add centre" puts its point, shown to who reaches the button by keyboard. */}
      {drawing && <div className="draw-crosshair" aria-hidden="true" />}
      <TrackPanel
        map={map}
        track={track}
        onRemove={onRemove}
        onFail={onFail}
        drawn={{ points: points.length, tools }}
      />
    </>
  )
}
