import {
  addPeakIcon,
  baseStyle,
  isMissingLabelArchive,
  MAP_MIN_ZOOM,
  type Risc,
  registerProtocols,
  setSlopeVisible,
  setViewCredit,
  views,
} from '@ubac/map-engine'
import { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { clampLocationHash, removeKeepingHash } from './hash'
import { configureWorker } from './worker'

interface Props {
  slope: boolean
  onMap?: (map: MapLibreMap | null) => void
}

declare global {
  interface Window {
    /** Exposed for end-to-end tests only. */
    __ubacMap?: MapLibreMap
    __ubacSlopeColours?: Risc
  }
}

export function MapView({ slope, onMap }: Props) {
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
    registerProtocols({
      slopeBaseUrl: import.meta.env.VITE_SLOPE_BASE_URL,
      // Test builds only (the e2e server sets the flag); read once, here. Never set in production.
      slopeColours: import.meta.env.VITE_TEST_HOOKS ? window.__ubacSlopeColours : undefined,
    })
    // Registered before the map so it runs before MapLibre's own hashchange listener.
    clampLocationHash()
    const onHashChange = () => clampLocationHash()
    window.addEventListener('hashchange', onHashChange)
    const instance = new MapLibreMap({
      container: container.current,
      style: baseStyle({ labels: { baseUrl: import.meta.env.VITE_BASEMAP_BASE_URL } }),
      ...views.europe,
      minZoom: MAP_MIN_ZOOM,
      maxPitch: 80,
      // Added through `setViewCredit`, so the legend can add the credit of the source in view.
      attributionControl: false,
      hash: true,
    })
    setViewCredit(instance)
    // A missing label archive (a 404) leaves the map without names there (FR-011) and is not an
    // error. Having a listener stops MapLibre from logging, so every other error is logged here.
    instance.on('error', (event) => {
      if (!isMissingLabelArchive(event)) console.error(event.error)
    })
    const icons = new AbortController()
    // Marks the moment the style is parsed and sources are declared. Tests and perf
    // measurements wait for this; tiles keep streaming in afterwards.
    instance.once('style.load', () => {
      styleReady.current = true
      setSlopeVisible(instance, slopeRef.current)
      addPeakIcon(instance, icons.signal).catch((error) => {
        if (!icons.signal.aborted) console.error('Cannot add the peak icon:', error)
      })
      container.current?.setAttribute('data-map-ready', '')
      performance.mark('ubac:style-ready')
    })
    map.current = instance
    window.__ubacMap = instance
    onMapRef.current?.(instance)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      icons.abort()
      styleReady.current = false
      onMapRef.current?.(null)
      removeKeepingHash(instance)
      map.current = null
    }
  }, [])

  useEffect(() => {
    const instance = map.current
    // Not isStyleLoaded(): it is false while tiles stream in, and the click would be lost.
    if (instance && styleReady.current) setSlopeVisible(instance, slope)
  }, [slope])

  return <section ref={container} className="map" aria-label="3D map" />
}
