import { type CameraState, sameCamera, samePlace } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { cameraOf } from './cameraOf'

/**
 * Whether the camera is still where the app put it. `left` is called once a flight of the app's is
 * stopped or taken over before it gets there, or once the camera is moved away from where it
 * rests. `arrived` is called when a flight gets there. The flight's own events carry `mark`.
 */
export function followCamera(
  map: MapLibreMap,
  mark: string,
  left: () => void,
  arrived?: () => void,
) {
  let rest: CameraState | null = null
  /** Where the flight on its way is heading. */
  let flying: CameraState | null = null
  /** When its time is up. */
  let due = 0
  let frame = 0
  const leave = () => {
    flying = null
    rest = null
    left()
  }
  // Any other move during a flight (a drag, a search pick, a deep link) takes over from it.
  const onStart = (event: object) => {
    if (flying && !(mark in event)) leave()
  }
  const onEnd = (event: object) => {
    cancelAnimationFrame(frame)
    // A frame later: `flyTo` ends the move it replaces before it starts its own.
    frame = requestAnimationFrame(() => {
      if (map.isMoving()) return
      if (flying) {
        if (!(mark in event)) return
        // A press on the map stops a flight half way. One that ran its time got there, even where
        // the terrain changed its zoom and tilt to keep the camera out of it.
        const now = cameraOf(map)
        const ran = performance.now() >= due
        if (!(ran ? samePlace : sameCamera)(flying, now)) return leave()
        flying = null
        rest = now
        arrived?.()
      } else if (!rest || !sameCamera(rest, cameraOf(map))) leave()
    })
  }
  map.on('movestart', onStart)
  map.on('moveend', onEnd)
  return {
    /** The camera is here already. */
    rest(at: CameraState) {
      rest = at
    },
    /** A flight there starts now: call before it, with any earlier move stopped. */
    expect(destination: CameraState, duration: number) {
      flying = destination
      due = performance.now() + duration
      rest = null
    },
    stop() {
      cancelAnimationFrame(frame)
      map.off('movestart', onStart)
      map.off('moveend', onEnd)
    },
  }
}
