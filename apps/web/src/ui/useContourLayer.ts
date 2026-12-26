import { reliefImage } from '@ubac/map-engine'
import type { createContourLayer } from '@ubac/map-engine/contour-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'

/**
 * Draws the contour lines while they are on. Their code and worker are loaded the first time and
 * not before; switched off, nothing of them reads or computes. Returns whether some are missing,
 * until they are switched off: on again, they are all read again.
 */
export function useContourLayer(map: MapLibreMap | null, on: boolean, painted: boolean) {
  const layer = useRef<ReturnType<typeof createContourLayer>>(undefined)
  const latest = useRef(painted)
  latest.current = painted
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!map || !on) return
    let dropped = false
    import('@ubac/map-engine/contour-layer')
      .then(({ createContourLayer }) => {
        if (dropped) return
        const options = {
          readDem: reliefImage,
          painted: latest.current,
          onFailed: () => setFailed(true),
        }
        layer.current = createContourLayer(map, options)
      })
      .catch((error) => {
        console.error('Cannot load the contour lines:', error)
        if (!dropped) setFailed(true)
      })
    return () => {
      dropped = true
      setFailed(false)
      layer.current?.destroy()
      layer.current = undefined
    }
  }, [map, on])

  useEffect(() => layer.current?.setPainted(painted), [painted])

  return failed
}
