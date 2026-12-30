import {
  addGlacierImage,
  addPeakIcon,
  baseStyle,
  type EdgesMap,
  followSharpRelief,
  formatCamera,
  isMissingLabelArchive,
  type LinkedPoint,
  MAP_MAX_PITCH,
  MAP_MIN_ZOOM,
  type MapViewId,
  pointHash,
  type RevealMap,
  type Risc,
  readAheadRelief,
  redrawTileEdges,
  registerProtocols,
  retryFailures,
  type SharpMap,
  setGlaciers,
  setMapView,
  setPisteGrades,
  setViewCredit,
  sharpRelief,
  views,
  watchFailedTiles,
} from '@ubac/map-engine'
import { GPUInitializationError, Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { PHONE } from '../media'
import { isHashHeld } from '../track/holdHash'
import { loadCamera, saveCamera } from '../ui/viewState'
import { cameraOf } from './cameraOf'
import { clampLocationHash, openAt, removeKeepingHash } from './hash'
import { clearOfPanels } from './inset'
import { smoothWheel } from './smoothWheel'
import { configureWorker } from './worker'

/**
 * The room the card of a linked point takes, above it and half its width to each side. Below, a
 * line that a legend may still add once it knows what the view has.
 */
const CARD_ROOM = { top: 140, bottom: 40, left: 180, right: 180 }

interface Props {
  view: MapViewId
  /** The ski pistes show the colour of their grade. */
  pisteGrades: boolean
  /** The marked point, as it is when the map is made: a link that says no place opens on it. */
  point: LinkedPoint | null
  onMap?: (map: MapLibreMap | null) => void
  /** The browser gives no WebGL 2, so there is no map. */
  onCannotDraw: () => void
}

declare global {
  interface Window {
    /** Exposed for end-to-end tests only. */
    __ubacMap?: MapLibreMap
    __ubacSlopeColours?: Risc
    /** Set by end-to-end tests that need less than the whole map (`e2e/test.ts`). */
    __ubacTestMap?: 'light' | 'heights'
    /** Set by end-to-end tests: a video of a few frames. */
    __ubacVideo?: {
      fps: number
      seconds: number
      holdSeconds: number
      stops: number
      limitMs: number
    }
  }
}

/** A quarter of the pixels each way: enough for tests that do not look at the picture. */
const TEST_MAP_PIXEL_RATIO = 0.25

export function MapView({ view, pisteGrades, point, onMap, onCannotDraw }: Props) {
  const container = useRef<HTMLElement>(null)
  const map = useRef<MapLibreMap | null>(null)
  const viewRef = useRef(view)
  viewRef.current = view
  const gradesRef = useRef(pisteGrades)
  gradesRef.current = pisteGrades
  const onMapRef = useRef(onMap)
  onMapRef.current = onMap
  const cannotDraw = useRef(onCannotDraw)
  cannotDraw.current = onCannotDraw
  const styleReady = useRef(false)
  // Read on the first render, before anything has written the address.
  const [opensOn] = useState(() => (window.location.hash ? null : point))

  useEffect(() => {
    if (!container.current) return
    configureWorker()
    registerProtocols({
      slopeBaseUrl: import.meta.env.VITE_SLOPE_BASE_URL,
      // Test builds only (the e2e server sets the flag); read once, here. Never set in production.
      slopeColours: import.meta.env.VITE_TEST_HOOKS ? window.__ubacSlopeColours : undefined,
    })
    // An address that says no place opens on its marked point, or else where the map was left,
    // as if it were a link there.
    openAt(opensOn ? pointHash(opensOn) : loadCamera())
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
    // Test builds only: the 3D relief and the number of pixels are most of the time a runner
    // without a GPU takes to draw. Positions stay the same.
    const testMap = import.meta.env.VITE_TEST_HOOKS ? window.__ubacTestMap : undefined
    if (testMap === 'light') delete style.terrain
    let instance: MapLibreMap
    try {
      instance = new MapLibreMap({
        container: container.current,
        style,
        ...views.europe,
        minZoom: MAP_MIN_ZOOM,
        maxPitch: MAP_MAX_PITCH,
        // Added through `setViewCredit`, so the legend can add the credit of the source in view.
        attributionControl: false,
        hash: true,
        ...(testMap ? { pixelRatio: TEST_MAP_PIXEL_RATIO } : {}),
      })
    } catch (error) {
      window.removeEventListener('hashchange', onHashChange)
      // Any other error is a fault of ours.
      if (!(error instanceof GPUInitializationError)) throw error
      console.error(error)
      cannotDraw.current()
      return
    }
    setViewCredit(instance)
    // A legend may lie over the middle of a small screen, where the linked point would be.
    if (opensOn) {
      const offset = clearOfPanels(instance, 0, CARD_ROOM)
      if (offset[0] || offset[1]) instance.easeTo({ center: opensOn, offset, duration: 0 })
    }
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
    const stopRetries = retryFailures(instance as unknown as RevealMap)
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
    const stopWheel = smoothWheel(instance)
    const icons = new AbortController()
    // Marks the moment the style is parsed and sources are declared. Tests and perf
    // measurements wait for this; tiles keep streaming in afterwards.
    instance.once('style.load', () => {
      styleReady.current = true
      addGlacierImage(instance)
      setMapView(instance, viewRef.current)
      setGlaciers(instance, viewRef.current)
      setPisteGrades(instance, gradesRef.current)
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
      stopRetries()
      stopEdges()
      stopSharp?.()
      stopWheel()
      icons.abort()
      styleReady.current = false
      onMapRef.current?.(null)
      removeKeepingHash(instance)
      map.current = null
    }
  }, [opensOn])

  useEffect(() => {
    const instance = map.current
    // Not isStyleLoaded(): it is false while tiles stream in, and the click would be lost.
    if (!instance || !styleReady.current) return
    setMapView(instance, view)
    setGlaciers(instance, view)
    setPisteGrades(instance, pisteGrades)
  }, [view, pisteGrades])

  return <section ref={container} className="map" aria-label="3D map" />
}
