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
import {
  type Map as MapLibreMap,
  type MapMouseEvent,
  type MapTouchEvent,
  Marker,
} from 'maplibre-gl'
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
}

/**
 * A line drawn by hand. Its points live in this component's state and nowhere else (FR-006). The
 * map is never moved: the line grows where the user is looking.
 */
export function DrawnLine({ map, drawing, onDone, onRemove }: Props) {
  const [line, setLine] = useState(EMPTY_DRAWING)
  // Where the points are while one is being dragged.
  const [preview, setPreview] = useState<TrackPosition[] | null>(null)
  const points = preview ?? line.points
  // The line is the user's work: a map that cannot draw it is said, and the points stay.
  const [undrawn, setUndrawn] = useState(false)
  const onFail = useCallback(() => setUndrawn(true), [])
  // Changed to put the handles back where the line has its points.
  const [placed, setPlaced] = useState(0)
  const track = useMemo(() => ({ name: null, lines: drawnLines(points), uphill: null }), [points])

  const add = useCallback((at: TrackPosition) => setLine((now) => addPoint(now, at)), [])

  // Each new line is drawn anew, and may work.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `line` is what makes it stale
  useEffect(() => setUndrawn(false), [line])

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
  // biome-ignore lint/correctness/useExhaustiveDependencies: `placed` asks for the handles anew
  useEffect(() => {
    if (!map || !drawing) return
    const abort = new AbortController()
    // Ends the drag under way, if there is one.
    let end = () => {}
    // Set once a gesture is given up: what MapLibre still reports of it counts for nothing.
    let cut = false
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
        if (cut) return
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
    // MapLibre moves a dragged marker to the middle of the fingers, and hears no `touchcancel`: a
    // second finger or a cut gesture gives the drag up, and the point goes back.
    const giveUp = () => {
      cut = true
      end = () => {}
      for (const marker of markers) marker.remove()
      showTrack(map, drawnLines(line.points), abort.signal).catch(() => {
        if (!abort.signal.aborted) onFail()
      })
      setPreview(null)
      setPlaced((n) => n + 1)
    }
    const onTouch = (event: MapTouchEvent) => {
      if (event.originalEvent.touches.length > 1) giveUp()
    }
    // Added after the markers, so it runs after their own listeners and takes theirs away.
    map.on('touchstart', onTouch)
    map.on('touchcancel', giveUp)
    return () => {
      abort.abort()
      window.removeEventListener('mouseup', release)
      map.off('touchstart', onTouch)
      map.off('touchcancel', giveUp)
      for (const marker of markers) marker.remove()
      setPreview(null)
    }
  }, [map, drawing, line, placed, onFail])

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
        drawn={{ points: points.length, tools, undrawn }}
      />
    </>
  )
}
