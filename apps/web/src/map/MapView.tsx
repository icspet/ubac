import {
  baseStyle,
  clampHashZoom,
  MAP_MIN_ZOOM,
  registerProtocols,
  setSlopeVisible,
  type ViewName,
  views,
} from '@ubac/map-engine'
import { Map as MapLibreMap, NavigationControl } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { configureWorker } from './worker'

interface Props {
  view: ViewName
  slope: boolean
  onMap?: (map: MapLibreMap | null) => void
}

declare global {
  interface Window {
    /** Exposed for end-to-end tests only. */
    __ubacMap?: MapLibreMap
  }
}

export function MapView({ view, slope, onMap }: Props) {
  const container = useRef<HTMLElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const slopeRef = useRef(slope)
  slopeRef.current = slope
  const onMapRef = useRef(onMap)
  onMapRef.current = onMap
  const styleReady = useRef(false)

  useEffect(() => {
    if (!container.current) return
    configureWorker()
    registerProtocols()
    // Registered before the map so it runs before MapLibre's own hashchange listener.
    clampLocationHash()
    window.addEventListener('hashchange', clampLocationHash)
    const instance = new MapLibreMap({
      container: container.current,
      style: baseStyle(),
      ...views.europe,
      minZoom: MAP_MIN_ZOOM,
      maxPitch: 80,
      attributionControl: { compact: true },
      hash: true,
    })
    instance.addControl(
      new NavigationControl({ visualizePitch: true, showZoom: false }),
      'top-right',
    )
    // Marks the moment the style is parsed and sources are declared. Tests and perf
    // measurements wait for this; tiles keep streaming in afterwards.
    instance.once('style.load', () => {
      styleReady.current = true
      setSlopeVisible(instance, slopeRef.current)
      container.current?.setAttribute('data-map-ready', '')
      performance.mark('ubac:style-ready')
    })
    map.current = instance
    window.__ubacMap = instance
    onMapRef.current?.(instance)
    return () => {
      window.removeEventListener('hashchange', clampLocationHash)
      styleReady.current = false
      onMapRef.current?.(null)
      instance.remove()
      map.current = null
    }
  }, [])

  // Fly only when the user picks another view. On mount the map already starts at the
  // default view, or at the `#zoom/lat/lng` deep link, which a fly would override.
  const shownView = useRef(view)
  useEffect(() => {
    if (view === shownView.current) return
    shownView.current = view
    map.current?.flyTo({ ...views[view], duration: 2400, essential: true })
  }, [view])

  useEffect(() => {
    const instance = map.current
    // Not isStyleLoaded(): it is false while tiles stream in, and the click would be lost.
    if (instance && styleReady.current) setSlopeVisible(instance, slope)
  }, [slope])

  return <section ref={container} className="map" aria-label="3D map" />
}

/** A deep link below the minimum zoom opens at the minimum instead of being ignored. */
function clampLocationHash() {
  const hash = clampHashZoom(window.location.hash)
  if (hash) window.history.replaceState(window.history.state, '', hash)
}
