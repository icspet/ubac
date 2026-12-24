import {
  FLIGHT_MS,
  locationCamera,
  locationReach,
  type Position,
  showLocation,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { clearOffset, measureInset } from '../map/inset'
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

const onScreen = (map: MapLibreMap, { lng, lat }: Position) => {
  const { x, y } = map.project([lng, lat])
  const { clientWidth, clientHeight } = map.getContainer()
  return x >= 0 && x <= clientWidth && y >= 0 && y <= clientHeight
}

/**
 * An open panel or a legend would cover the dot: the camera then aims beside it. It depends on the
 * screen and on the rounded place only, never on the exact one.
 */
const clearOfPanels = (map: MapLibreMap, reach: number) => {
  const { width, height } = map.getContainer().getBoundingClientRect()
  const panel = document.querySelector('.filter--open') ?? document.querySelector('.track-panel')
  const inset = measureInset(panel?.getBoundingClientRect(), width, height)
  return clearOffset(inset, width, height, reach)
}

/**
 * "Where I am": one reading for each press, nothing before it. The position lives in this hook and
 * in the map's memory only. It is never stored, logged or sent (spec 010, FR-003).
 */
export function useLocation(map: MapLibreMap | null) {
  const [message, setMessage] = useState<LocationMessage | null>(null)
  const [shown, setShown] = useState(false)
  const dot = useRef<{ at: Position; remove: () => void } | null>(null)
  /** The reading under way, if one is. */
  const reading = useRef<object | null>(null)
  const giveUp = useRef<number | undefined>(undefined)

  const hide = useCallback(() => {
    dot.current?.remove()
    dot.current = null
    setShown(false)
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

  const press = () => {
    if (!map || reading.current) return
    // A press with the dot in sight takes it away; elsewhere it reads where you are now.
    const inSight = dot.current !== null && onScreen(map, dot.current.at)
    hide()
    if (inSight) return setMessage(null)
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
        setShown(true)
        const duration = motionQuery().matches ? 0 : FLIGHT_MS
        const camera = locationCamera(at)
        const offset = clearOfPanels(map, locationReach(camera))
        moveCamera(map, { ...camera, pitch: map.getPitch(), duration }, offset)
      },
      (error) => end(FAILURES[error.code] ?? 'unavailable'),
      READ,
    )
  }

  return { press, shown, message }
}
