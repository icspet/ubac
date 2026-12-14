import { baseStyle, registerProtocols, type ViewName, views } from '@ubac/map-engine'
import { Map as MapLibreMap, NavigationControl } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

interface Props {
  view: ViewName
}

declare global {
  interface Window {
    /** Exposed for end-to-end tests only. */
    __ubacMap?: MapLibreMap
  }
}

export function MapView({ view }: Props) {
  const container = useRef<HTMLElement>(null)
  const map = useRef<MapLibreMap | null>(null)

  useEffect(() => {
    if (!container.current) return
    registerProtocols()
    const instance = new MapLibreMap({
      container: container.current,
      style: baseStyle(),
      ...views.europe,
      maxPitch: 80,
      attributionControl: { compact: true },
      hash: true,
    })
    instance.addControl(
      new NavigationControl({ visualizePitch: true, showZoom: false }),
      'top-right',
    )
    map.current = instance
    window.__ubacMap = instance
    return () => {
      instance.remove()
      map.current = null
    }
  }, [])

  useEffect(() => {
    map.current?.flyTo({ ...views[view], duration: 2400, essential: true })
  }, [view])

  return <section ref={container} className="map" aria-label="Mapa 3D" />
}
