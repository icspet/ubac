import { pointMoved } from '@ubac/map-engine'
import { pathFinder, SNAP_M, SNAP_PX, snapReach } from '@ubac/map-engine/paths'
import {
  type Answer,
  addPoint,
  answerStretch,
  clear,
  correctPoint,
  drawnLine,
  EMPTY_DRAWING,
  type Line,
  metresBetween,
  movePoint,
  type PathStretch,
  pendingStretches,
  retryStretches,
  showTrack,
  straightReasons,
  type TrackPosition,
  undo,
} from '@ubac/map-engine/track'
import {
  type Map as MapLibreMap,
  type MapMouseEvent,
  type MapTouchEvent,
  Marker,
} from 'maplibre-gl'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PATHS_NOTE } from '../ui/filterNote'
import { Icon } from '../ui/Icon'
import { sheetCovers } from '../ui/publishHeight'
import { REST_MS } from './rest'
import { TrackPanel } from './TrackPanel'

const HANDLE = 'draw-point'
/** Pixels between the cross and the low sheet of a phone. Draw.css has the same number. */
const CROSS_ROOM = 40
const NO_PATH = 'No path to follow in the map data. Straight line.'
const SEARCHING = 'Looking for a path.'
const PATHS_UNREAD = 'Cannot load paths. Straight line.'

/** How far from a point of the screen a path is looked for, in metres. */
function reachAt(map: MapLibreMap, { x, y }: { x: number; y: number }): number {
  const at = map.unproject([x, y])
  // The nearer of the two sides: past a ridge, the pixel beside is on another slope far behind.
  const sides = [-SNAP_PX, SNAP_PX].map((dx) => {
    const beside = map.unproject([x + dx, y])
    return metresBetween([at.lng, at.lat], [beside.lng, beside.lat])
  })
  return snapReach(Math.min(...sides))
}

/** Draws the line of the points, its straight stretches dashed. */
function show(map: MapLibreMap, line: Line, signal: AbortSignal) {
  const { lines, dashes } = drawnLine(line)
  return showTrack(map, lines, signal, { dashes })
}

interface Props {
  map: MapLibreMap | null
  /** Draw mode: taps add points and the points can be dragged. */
  drawing: boolean
  onDone: () => void
  onRemove: () => void
  /** How many points there are to lose, for who is about to take the line away. */
  onCount: (points: number) => void
  filtered?: boolean | undefined
  plain?: boolean | undefined
}

/**
 * A line drawn by hand. Its points live in this component's state and nowhere else (FR-006). The
 * map is never moved: the line grows where the user is looking.
 */
export function DrawnLine(props: Props) {
  const { map, drawing, onDone, onRemove, onCount, filtered, plain } = props
  const [line, setLine] = useState(EMPTY_DRAWING)
  // Kept for the handles, which are not made again when a search answers.
  const latest = useRef(line)
  latest.current = line
  // Off when the page opens, and not remembered (spec 015, FR-001).
  const [follow, setFollow] = useState(false)
  // Where the points are while one is being dragged.
  const [preview, setPreview] = useState<Line | null>(null)
  const shape = preview ?? line
  const { points } = shape
  // How far each point reaches for a path, from the zoom it was put at.
  const reaches = useRef(new WeakMap<TrackPosition, number>())
  // The dragged point has gone on since the figures were asked for.
  const [moving, setMoving] = useState(false)
  // Points tapped before the terrain under them was all there, with the pixel of each tap.
  const tapped = useRef<{ point: TrackPosition; x: number; y: number }[]>([])
  // A correction would rebuild the handles, and end a drag under way: it waits for the next rest.
  const dragging = useRef(false)
  // The line is the user's work: a map that cannot draw it is said, and the points stay.
  const [undrawn, setUndrawn] = useState(false)
  const onFail = useCallback(() => setUndrawn(true), [])
  // Changed to put the handles back where the line has its points.
  const [placed, setPlaced] = useState(0)
  const track = useMemo(() => ({ name: null, ...drawnLine(shape), uphill: null }), [shape])

  const add = useCallback(
    (at: TrackPosition, reach: number) => {
      reaches.current.set(at, reach)
      setLine((now) => addPoint(now, at, follow))
    },
    [follow],
  )

  // The search for paths lives as long as the line: what it was asked is dropped with it.
  const search = useRef<{
    finder: ReturnType<typeof pathFinder>
    abort: AbortController
    asked: WeakSet<PathStretch>
  } | null>(null)
  useEffect(() => {
    const finder = pathFinder({ baseUrl: import.meta.env.VITE_BASEMAP_BASE_URL })
    const abort = new AbortController()
    search.current = { finder, abort, asked: new WeakSet() }
    return () => {
      abort.abort()
      finder.stop()
    }
  }, [])

  // Each stretch that waits for a path is searched once. A search is not stopped when its stretch
  // leaves the line: undo brings the stretch back, and its answer with it.
  useEffect(() => {
    if (!search.current) return
    const { finder, abort, asked } = search.current
    for (const { stretch, from, to } of pendingStretches(line)) {
      if (asked.has(stretch)) continue
      asked.add(stretch)
      const reach = [from, to].map((p) => reaches.current.get(p) ?? SNAP_M) as [number, number]
      finder
        .find(from, to, abort.signal, reach)
        .then(
          (found): Answer =>
            found.ok ? { line: found.line, leads: found.leads } : { reason: found.reason },
          // Said in the panel. Not logged: the error may quote the places of the line.
          (): Answer => ({ reason: 'failed' }),
        )
        .then((answer) => {
          if (!abort.signal.aborted) setLine((now) => answerStretch(now, stretch, answer))
        })
    }
  }, [line])

  // Each new line is drawn anew, and may work.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `line` is what makes it stale
  useEffect(() => setUndrawn(false), [line])

  useEffect(() => {
    onCount(line.points.length)
    return () => onCount(0)
  }, [line, onCount])

  // A tap on relief still loading lands somewhere else once it is there: the same pixel is read
  // again, as the point card does. A camera that moves leaves the pixel meaning nothing.
  useEffect(() => {
    if (!map) return
    const forget = () => {
      tapped.current = []
    }
    const correct = () => {
      if (dragging.current) return
      for (const { point, x, y } of tapped.current) {
        const to = map.unproject([x, y])
        if (!pointMoved({ lng: point[0], lat: point[1] }, to)) continue
        const corrected: TrackPosition = [to.lng, to.lat]
        reaches.current.set(corrected, reaches.current.get(point) ?? SNAP_M)
        setLine((now) => correctPoint(now, point, corrected))
      }
      forget()
    }
    map.on('idle', correct)
    map.on('movestart', forget)
    return () => {
      map.off('idle', correct)
      map.off('movestart', forget)
    }
  }, [map])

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
      const point: TrackPosition = [event.lngLat.lng, event.lngLat.lat]
      // While the camera moves, the pixel is on its way to another place.
      if (!map.isMoving()) tapped.current.push({ point, x: event.point.x, y: event.point.y })
      add(point, reachAt(map, event.point))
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
  // map at once; React hears when it starts and each time it comes to rest.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `placed` asks for the handles anew
  useEffect(() => {
    if (!map || !drawing) return
    const abort = new AbortController()
    // Ends the drag under way, if there is one.
    let end = () => {}
    // Set once a gesture is given up: what MapLibre still reports of it counts for nothing.
    let cut = false
    let rest: number | undefined
    // The figures shown are no longer of the line on the map.
    let behind = false
    const settle = () => {
      window.clearTimeout(rest)
      behind = false
      dragging.current = false
      setMoving(false)
    }
    const release = () => end()
    // MapLibre ends a drag only over the map: a button let go over a panel would leave the point
    // stuck to the mouse.
    window.addEventListener('mouseup', release)
    const markers = line.points.map((point, index) => {
      const element = document.createElement('div')
      element.className = HANDLE
      element.dataset.lng = String(point[0])
      element.dataset.lat = String(point[1])
      const marker = new Marker({ element, draggable: true })
        .setLngLat([point[0], point[1]])
        .addTo(map)
      const moved = (): TrackPosition => {
        const { lng, lat } = marker.getLngLat()
        return [lng, lat]
      }
      const drop = () => {
        end = () => {}
        const to = moved()
        settle()
        setPreview(null)
        reaches.current.set(to, reachAt(map, map.project([to[0], to[1]])))
        setLine((now) => movePoint(now, index, to, follow))
      }
      marker.on('drag', () => {
        if (cut) return
        end = drop
        dragging.current = true
        // This point is where the user puts it now; the others still wait for the relief.
        tapped.current = tapped.current.filter((tap) => tap.point !== point)
        const next = movePoint(latest.current, index, moved(), follow)
        // Not logged: the error may quote the places of the line.
        show(map, next, abort.signal).catch(() => {
          if (!abort.signal.aborted) onFail()
        })
        if (!behind) {
          behind = true
          setMoving(true)
        }
        window.clearTimeout(rest)
        rest = window.setTimeout(() => {
          behind = false
          setPreview(next)
          setMoving(false)
        }, REST_MS)
      })
      marker.on('dragend', release)
      return marker
    })
    // MapLibre moves a dragged marker to the middle of the fingers, and hears no `touchcancel`: a
    // second finger or a cut gesture gives the drag up, and the point goes back.
    const giveUp = () => {
      cut = true
      end = () => {}
      settle()
      for (const marker of markers) marker.remove()
      // Not with the handles' signal: the state set above has React abort it before the line is
      // written back.
      show(map, latest.current, new AbortController().signal).catch(onFail)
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
      settle()
      setPreview(null)
    }
  }, [map, drawing, line.points, placed, follow, onFail])

  const addCentre = () => {
    if (!map) return
    const { clientWidth: width, clientHeight: height } = map.getContainer()
    // Over the sheet where that covers the middle, as the cross is (Draw.css).
    const y = height - sheetCovers() - CROSS_ROOM
    const centre = y < height / 2 ? map.unproject([width / 2, y]) : map.getCenter()
    add([centre.lng, centre.lat], reachAt(map, map.project(centre)))
  }

  const tools = drawing && (
    <div className="draw-tools">
      <button
        type="button"
        className="draw-tools__button draw-tools__button--words draw-tools__centre"
        onClick={addCentre}
      >
        <Icon name="centre" />
        Add centre
      </button>
      <button
        type="button"
        className="draw-tools__button draw-tools__button--words"
        aria-pressed={follow}
        onClick={() => setFollow((on) => !on)}
      >
        <Icon name="paths" filled={follow} />
        Follow paths
      </button>
      <button
        type="button"
        className="draw-tools__button"
        aria-label="Undo"
        disabled={line.past.length === 0}
        onClick={() => setLine(undo)}
      >
        <Icon name="undo" />
        <span className="button-label">Undo</span>
      </button>
      <button
        type="button"
        className="draw-tools__button"
        aria-label="Clear"
        disabled={line.points.length === 0}
        onClick={() => setLine(clear)}
      >
        <Icon name="clear" />
        <span className="button-label">Clear</span>
      </button>
      <button type="button" className="draw-tools__button" aria-label="Done" onClick={onDone}>
        <Icon name="done" />
        <span className="button-label">Done</span>
      </button>
    </div>
  )

  const reasons = straightReasons(shape)
  const unread = reasons.includes('failed')
  const searching = pendingStretches(shape).length > 0
  const notice = [
    // A dragged point is searched once it is let go.
    searching && !preview && SEARCHING,
    reasons.some((reason) => reason !== 'failed') && NO_PATH,
    unread && PATHS_UNREAD,
  ]
    .filter(Boolean)
    .join(' ')
  const drawn = {
    points: points.length,
    tools,
    undrawn,
    moving: moving || searching,
    notice,
    onRetry: unread ? () => setLine(retryStretches) : undefined,
    warning: (drawing && follow) || shape.stretches.some(Boolean) ? PATHS_NOTE : undefined,
  }

  return (
    <>
      {/* Where "Add centre" puts its point, shown to who reaches the button by keyboard. */}
      {drawing && <div className="draw-crosshair" aria-hidden="true" />}
      <TrackPanel
        map={map}
        track={track}
        onRemove={onRemove}
        onFail={onFail}
        filtered={filtered}
        plain={plain}
        drawn={drawn}
      />
    </>
  )
}
