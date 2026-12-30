import {
  FLIGHT_MS,
  locationCamera,
  locationReach,
  type Position,
  showLocation,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { clearOfPanels, SHOW_MS } from '../map/inset'
import { onceLanded } from '../map/landed'
import { addSearchMarker, moveCamera } from '../map/searchTarget'
import { motionQuery } from '../media'

/** What is said, and read out. */
export const LOCATION_MESSAGES = {
  looking: 'Finding your location',
  shown: 'Location shown',
  denied: 'Location permission denied',
  unavailable: 'Location not available',
  timeout: 'Location request timed out',
} as const

export type LocationMessage = keyof typeof LOCATION_MESSAGES

/** By `GeolocationPositionError.code`; any other means there is no position to give. */
const FAILURES: Record<number, LocationMessage> = { 1: 'denied', 3: 'timeout' }
const READ: PositionOptions = { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
/** A permission question left open calls nothing back: after this, the button works again. */
const GIVE_UP_MS = 60_000
/** How long a message stays once there is nothing more to wait for. */
const SAID_MS = 6000

/** Pixels the middle of the map may shift on its own: the relief under it loads. */
const STILL = 8

const onScreen = (map: MapLibreMap, { lng, lat }: Position) => {
  const { x, y } = map.project([lng, lat])
  const { clientWidth, clientHeight } = map.getContainer()
  return x >= 0 && x <= clientWidth && y >= 0 && y <= clientHeight
}

/**
 * "Where I am": one reading for each press, nothing before it. The position lives in this hook and
 * in the map's memory only. It is never stored, logged or sent (spec 010, FR-003).
 */
export function useLocation(map: MapLibreMap | null) {
  const [message, setMessage] = useState<LocationMessage | null>(null)
  /** The map is where the last press took it. */
  const [here, setHere] = useState(false)
  const dot = useRef<{ at: Position; remove: () => void } | null>(null)
  /** The reading under way, if one is. */
  const reading = useRef<object | null>(null)
  const giveUp = useRef<number | undefined>(undefined)
  /** The map is moving to keep the dot clear of a panel that has grown: it stays there. */
  const clearing = useRef(false)

  const hide = useCallback(() => {
    dot.current?.remove()
    dot.current = null
    setHere(false)
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new map starts with nothing
  useEffect(
    () => () => {
      reading.current = null
      window.clearTimeout(giveUp.current)
      hide()
    },
    [map, hide],
  )

  useEffect(() => {
    if (!message || message === 'looking') return
    const timer = window.setTimeout(() => setMessage(null), SAID_MS)
    return () => window.clearTimeout(timer)
  }, [message])

  // Dragged or moved by keys, the map is no longer there, however little; zoomed or turned round
  // it, it is while the dot is in sight.
  useEffect(() => {
    if (!map || !here) return
    const read = () => ({
      centre: map.getCenter(),
      turn: [map.getZoom(), map.getBearing(), map.getPitch()].join(),
    })
    // Still flying there, the first rest is the arrival.
    let last = map.isMoving() ? undefined : read()
    const leave = () => setHere(false)
    const rest = () => {
      const next = read()
      if (clearing.current) last = next
      clearing.current = false
      const from = map.project(last?.centre ?? next.centre)
      const to = map.project(next.centre)
      const moved = last?.turn === next.turn && Math.hypot(to.x - from.x, to.y - from.y) > STILL
      last = next
      if (moved || !dot.current || !onScreen(map, dot.current.at)) leave()
    }
    const drag = ({ originalEvent }: { originalEvent?: unknown }) => {
      // Two fingers zoom or turn: `rest` says whether that left.
      const { touches } = (originalEvent ?? {}) as Partial<TouchEvent>
      if (!touches || touches.length < 2) leave()
    }
    map.on('dragstart', drag)
    map.on('moveend', rest)
    return () => {
      map.off('dragstart', drag)
      map.off('moveend', rest)
    }
  }, [map, here])

  const press = () => {
    if (!map || reading.current) return
    // A press there takes the dot away; from elsewhere it goes back, to where you are now.
    hide()
    if (here) return setMessage(null)
    if (!window.isSecureContext || !navigator.geolocation) return setMessage('unavailable')
    const read = {}
    reading.current = read
    setMessage('looking')
    const end = (next: LocationMessage) => {
      if (reading.current !== read) return false
      reading.current = null
      window.clearTimeout(giveUp.current)
      setMessage(next)
      return true
    }
    giveUp.current = window.setTimeout(() => end('timeout'), GIVE_UP_MS)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!end('shown')) return
        const at = { lng: coords.longitude, lat: coords.latitude, accuracy: coords.accuracy }
        const hideDot = showLocation(map, at)
        // A hollow ring, seen only while the terrain stands in front of the dot.
        const ring = addSearchMarker(map, [at.lng, at.lat], {
          opacity: '0',
          opacityWhenCovered: '1',
        })
        dot.current = {
          at,
          remove: () => {
            hideDot()
            ring.remove()
          },
        }
        setHere(true)
        const duration = motionQuery().matches ? 0 : FLIGHT_MS
        const camera = locationCamera(at)
        // It depends on the screen and on the rounded place only, never on the exact one.
        const reach = locationReach(camera)
        const aim = { ...camera, pitch: map.getPitch() }
        const offset = clearOfPanels(map, reach)
        moveCamera(map, { ...aim, duration }, offset)
        onceLanded(map, () => {
          if (!dot.current) return
          const clear = clearOfPanels(map, reach)
          if (Math.hypot(clear[0] - offset[0], clear[1] - offset[1]) < 1) return
          clearing.current = true
          moveCamera(map, { ...aim, duration: duration && SHOW_MS }, clear)
        })
      },
      (error) => end(FAILURES[error.code] ?? 'unavailable'),
      READ,
    )
  }

  return { press, here, message }
}
