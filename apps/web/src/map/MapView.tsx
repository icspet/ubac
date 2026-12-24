import {
  addPeakIcon,
  baseStyle,
  type EdgesMap,
  followSharpRelief,
  formatCamera,
  isMissingLabelArchive,
  MAP_MAX_PITCH,
  MAP_MIN_ZOOM,
  type MapViewId,
  type RevealMap,
  type Risc,
  readAheadRelief,
  redrawTileEdges,
  registerProtocols,
  type SharpMap,
  setMapView,
  setViewCredit,
  sharpRelief,
  views,
  watchFailedTiles,
} from '@ubac/map-engine'
import { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { PHONE } from '../media'
import { isHashHeld } from '../track/holdHash'
import { loadCamera, saveCamera } from '../ui/viewState'
import { cameraOf } from './cameraOf'
import { clampLocationHash, openAt, removeKeepingHash } from './hash'
import { configureWorker } from './worker'

interface Props {
  view: MapViewId
  onMap?: (map: MapLibreMap | null) => void
}

declare global {
  interface Window {
    /** Exposed for end-to-end tests only. */
    __ubacMap?: MapLibreMap
    __ubacSlopeColours?: Risc
    /** Set by end-to-end tests that do not look at the terrain (`e2e/test.ts`). */
    __ubacLightMap?: boolean
  }
}

export function MapView({ view, onMap }: Props) {
  const container = useRef<HTMLElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view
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
    // An address that says no place opens where the map was left, as if it were a link there.
    openAt(loadCamera())
    // Registered before the map so it runs before MapLibre's own hashchange listener.
    clampLocationHash()
    const onHashChange = () => clampLocationHash()
    window.addEventListener('hashchange', onHashChange)
    const sharp = sharpRelief({
      pixelRatio: window.devicePixelRatio,
      coarse: window.matchMedia('(pointer: coarse)').matches,
      narrow: window.matchMedia(PHONE).matches,
    })
    const style = baseStyle({
      labels: { baseUrl: import.meta.env.VITE_BASEMAP_BASE_URL },
      sharpRelief: sharp,
    })
    // Test builds only: the 3D relief is most of the time a runner without a GPU takes to draw.
    if (import.meta.env.VITE_TEST_HOOKS && window.__ubacLightMap) delete style.terrain
    const instance = new MapLibreMap({
      container: container.current,
      style,
      ...views.europe,
      minZoom: MAP_MIN_ZOOM,
      maxPitch: MAP_MAX_PITCH,
      // Added through `setViewCredit`, so the legend can add the credit of the source in view.
      attributionControl: false,
      hash: true,
    })
    setViewCredit(instance)
    // Where the map rests, for the next visit: nothing until it is somewhere else than where it
    // opened, as a resize ends a move too. Not while the link must not record it: an opened line's
    // place stays off the device. After the other listeners, one of which ends the hold.
    let rested = formatCamera(cameraOf(instance))
    instance.on('moveend', () => {
      queueMicrotask(() => {
        if (isHashHeld(instance)) return
        const camera = cameraOf(instance)
        const written = formatCamera(camera)
        if (written === rested) return
        rested = written
        saveCamera(camera)
      })
    })
    watchFailedTiles(instance as unknown as RevealMap)
    // A missing label archive (a 404) leaves the map without names there (FR-011) and is not an
    // error. Having a listener stops MapLibre from logging, so every other error is logged here.
    instance.on('error', (event) => {
      if (!isMissingLabelArchive(event)) console.error(event.error)
    })
    // While the map rests, so that the next zoom in waits for one read less.
    instance.on('idle', () => {
      const { lng, lat } = instance.getCenter()
      readAheadRelief({ lng, lat, zoom: instance.getZoom() })
    })
    const stopEdges = redrawTileEdges(instance as unknown as EdgesMap)
    const stopSharp = sharp ? followSharpRelief(instance as unknown as SharpMap) : undefined
    const icons = new AbortController()
    // Marks the moment the style is parsed and sources are declared. Tests and perf
    // measurements wait for this; tiles keep streaming in afterwards.
    instance.once('style.load', () => {
      styleReady.current = true
      setMapView(instance, viewRef.current)
      addPeakIcon(instance, icons.signal).catch((error) => {
        if (!icons.signal.aborted) console.error('Cannot add the peak icon:', error)
      })
      container.current?.setAttribute('data-map-ready', '')
      performance.mark('ubac:style-ready')
    })
    map.current = instance
    // For tests and measuring tools only: it gives whoever asks all that the map holds.
    if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS) window.__ubacMap = instance
    onMapRef.current?.(instance)
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      stopEdges()
      stopSharp?.()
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
    if (instance && styleReady.current) setMapView(instance, view)
  }, [view])

  return <section ref={container} className="map" aria-label="3D map" />
}
