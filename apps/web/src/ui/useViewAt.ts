import { type CameraState, FLIGHT, sameCamera, type ViewName, views } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'

const cameraOf = (map: MapLibreMap): CameraState => {
  const { lng, lat } = map.getCenter()
  return { lng, lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }
}

const cameraOfView = (name: ViewName): CameraState => {
  const { center, zoom, pitch, bearing } = views[name]
  return { lng: center[0], lat: center[1], zoom, pitch, bearing }
}

/**
 * The view the camera is at, or null once it is somewhere else, and the action that flies to one.
 * A flight marks its view only if it arrives: a press on the map can stop it half way.
 */
export function useViewAt(map: MapLibreMap | null): [ViewName | null, (view: ViewName) => void] {
  // The map opens on Europe unless a deep link says otherwise, checked once it exists.
  const [at, setAt] = useState<ViewName | null>('europe')
  const rest = useRef<CameraState | null>(null)
  /** The view a flight is heading for. */
  const flying = useRef<ViewName | null>(null)

  useEffect(() => {
    if (!map) return
    const leave = () => {
      flying.current = null
      rest.current = null
      setAt(null)
    }
    if (sameCamera(cameraOfView('europe'), cameraOf(map))) rest.current = cameraOf(map)
    else leave()

    // Any other move during a flight (a drag, a search pick, a deep link) takes over from it.
    const onStart = (event: object) => {
      if (flying.current && !('ubacView' in event)) leave()
    }
    let frame = 0
    const onEnd = (event: object) => {
      cancelAnimationFrame(frame)
      // A frame later: `flyTo` ends the move it replaces before it starts its own.
      frame = requestAnimationFrame(() => {
        if (map.isMoving()) return
        if (flying.current) {
          if (!('ubacView' in event)) return
          if (!sameCamera(cameraOfView(flying.current), cameraOf(map))) return leave()
          flying.current = null
          rest.current = cameraOf(map)
        } else if (!rest.current || !sameCamera(rest.current, cameraOf(map))) leave()
      })
    }
    map.on('movestart', onStart)
    map.on('moveend', onEnd)
    return () => {
      cancelAnimationFrame(frame)
      map.off('movestart', onStart)
      map.off('moveend', onEnd)
    }
  }, [map])

  const pick = useCallback(
    (view: ViewName) => {
      setAt(view)
      if (!map) return
      // Stop first, so the end of an earlier flight is not taken for the end of this one.
      map.stop()
      flying.current = view
      rest.current = null
      map.flyTo(
        { ...views[view], duration: 2400, essential: true },
        { ubacView: view, [FLIGHT]: views[view] },
      )
    },
    [map],
  )

  return [at, pick]
}
