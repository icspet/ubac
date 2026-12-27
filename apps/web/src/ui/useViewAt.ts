import {
  type CameraState,
  FLIGHT,
  FLIGHT_MS,
  sameCamera,
  type ViewName,
  views,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cameraOf } from '../map/cameraOf'
import { followCamera } from '../map/followCamera'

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
  const follower = useRef<ReturnType<typeof followCamera> | null>(null)

  useEffect(() => {
    if (!map) return
    const following = followCamera(map, 'ubacView', () => setAt(null))
    follower.current = following
    if (sameCamera(cameraOfView('europe'), cameraOf(map))) following.rest(cameraOf(map))
    else setAt(null)
    return () => {
      following.stop()
      follower.current = null
    }
  }, [map])

  const pick = useCallback(
    (view: ViewName) => {
      setAt(view)
      if (!map) return
      // Stop first, so the end of an earlier flight is not taken for the end of this one.
      map.stop()
      follower.current?.expect(cameraOfView(view), FLIGHT_MS)
      map.flyTo(
        { ...views[view], duration: FLIGHT_MS, essential: true },
        { ubacView: view, [FLIGHT]: views[view] },
      )
    },
    [map],
  )

  return [at, pick]
}
