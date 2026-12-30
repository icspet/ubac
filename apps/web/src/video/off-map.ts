/** The map out of sight that the video and the poster take their pictures from. */
import { grafit } from '@ubac/design-tokens'
import {
  AERIAL_MIN_ZOOM,
  AERIAL_SERVICES,
  type AerialServiceId,
  addPeakIcon,
  aerialSource,
  BASEMAP_ATTRIBUTION,
  baseStyle,
  createAerialLayer,
  DEM_ATTRIBUTION,
  MAP_MAX_PITCH,
  type RevealMap,
  retryFailedTiles,
  servicesIn,
  setMapView,
  TERRAIN_SOURCE,
  viewFootprint,
  watchFailedTiles,
} from '@ubac/map-engine'
import type { LineProfile } from '@ubac/map-engine/profile'
import { lineGradient, trackBeforeId, type VideoPath } from '@ubac/map-engine/video'
import { type CameraOptions, Map as MapLibreMap } from 'maplibre-gl'
import { fetchPhoto } from '../ui/AerialView'

export const TRAVELLED = 'ubac-video-travelled'
const SOURCE = 'ubac-video-line'

/** The next time the map says `event`, or false after `limit`. Rejects when `signal` aborts. */
export function next(
  map: MapLibreMap,
  event: 'render' | 'idle',
  signal: AbortSignal,
  limit?: number,
) {
  return new Promise<boolean>((resolve, reject) => {
    const end = () => {
      clearTimeout(timer)
      map.off(event, heard)
      signal.removeEventListener('abort', aborted)
    }
    const heard = () => {
      end()
      resolve(true)
    }
    const aborted = () => {
      end()
      reject(signal.reason)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = () => {
      // A hidden page does not draw: the wait starts again until it is seen.
      if (document.hidden) return wait()
      end()
      resolve(false)
    }
    const wait = () => {
      timer = setTimeout(late, limit)
    }
    if (limit !== undefined) wait()
    if (signal.aborted) return aborted()
    map.on(event, heard)
    signal.addEventListener('abort', aborted)
    map.triggerRepaint()
  })
}

/**
 * A map of its own, so that the one on screen stays where it is, with the aerial photo. `close`
 * gives back all it holds.
 */
export async function openMap(
  container: HTMLElement,
  camera: CameraOptions,
  pixelRatio: number,
  signal: AbortSignal,
  /** Aborted when the graphics of the map are lost. `signal` has to follow it. */
  lost: AbortController,
  /** `relief`: our shading on a flat map, with no photo, to be read from straight above. */
  view: 'aerial' | 'relief' = 'aerial',
) {
  const style = baseStyle({ labels: { baseUrl: import.meta.env.VITE_BASEMAP_BASE_URL } })
  if (view === 'relief' || (import.meta.env.VITE_TEST_HOOKS && window.__ubacTestMap === 'light')) {
    delete style.terrain
  }
  signal.throwIfAborted()
  const map = new MapLibreMap({
    container,
    style,
    ...camera,
    maxPitch: MAP_MAX_PITCH,
    pixelRatio,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
  })
  // With a listener MapLibre does not log. The tiles that fail are looked up after each stop.
  map.on('error', () => {})
  // From the start: a map that loses its graphics before its style is there never says it is ready.
  map.on('webglcontextlost', () => lost.abort(new Error('The map was lost')))
  try {
    await new Promise<void>((resolve, reject) => {
      map.once('style.load', () => resolve())
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    setMapView(map, view)
    addPeakIcon(map, signal).catch(() => {})
    const photo = view === 'aerial' ? createAerialLayer(map, fetchPhoto) : null
    const close = () => {
      photo?.destroy()
      map.remove()
    }
    return { map, close }
  } catch (error) {
    map.remove()
    throw error
  }
}

/** The line in the colours of its slope, under the names: three layers over one source. */
export function drawLine(
  map: MapLibreMap,
  path: VideoPath,
  { columns }: LineProfile,
  widths: { casing: number; whole: number; travelled?: number },
) {
  map.addSource(SOURCE, {
    type: 'geojson',
    lineMetrics: true,
    data: {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: path.coordinates },
    },
  })
  const before = trackBeforeId(map)
  const add = (id: string, wide: number, gradient: ReturnType<typeof lineGradient>) =>
    map.addLayer(
      {
        id,
        type: 'line',
        source: SOURCE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-width': wide, 'line-gradient': gradient },
      },
      before,
    )
  const { casing, whole, travelled } = widths
  add('ubac-video-case', casing, lineGradient(path, columns, { alpha: 0.7, colour: grafit[950] }))
  // A line that is travelled over shows faint under the part already passed.
  const alpha = travelled === undefined ? 1 : 0.4
  add('ubac-video-whole', whole, lineGradient(path, columns, { alpha }))
  if (travelled !== undefined) {
    add(TRAVELLED, travelled, lineGradient(path, columns, { until: 0 }))
  }
}

export type Part = 'relief' | 'photo'

/** What the map lacks where it looks now: tiles that failed and, after a wait, those not there yet. */
export function lacking(
  map: MapLibreMap,
  services: Iterable<AerialServiceId>,
  waited: boolean,
  /** The source the relief comes from: the terrain, or the shading on a flat map. */
  ground: string = TERRAIN_SOURCE,
): Part[] {
  const failedTiles = watchFailedTiles(map as unknown as RevealMap)
  const blank = (source: string) =>
    failedTiles(source).length > 0 ||
    (waited && map.getSource(source) !== undefined && !map.isSourceLoaded(source))
  const photo = [...services].some((id) => blank(aerialSource(id)))
  return [...(blank(ground) ? (['relief'] as const) : []), ...(photo ? (['photo'] as const) : [])]
}

export const missingNote = (missing: ReadonlySet<Part>) =>
  missing.size ? `Part of the ${[...missing].sort().join(' and ')} did not load.` : ''

/** The ground in view, as points of its outline. */
export function footprintOf(map: MapLibreMap): [number, number][] {
  const { clientWidth, clientHeight } = map.getContainer()
  return viewFootprint(clientWidth, clientHeight, map.getPitch(), map.getVerticalFieldOfView()).map(
    (point) => map.unproject(point).toArray(),
  )
}

/**
 * Waits for what the map looks at, asking once more for what failed. Says which services' photo is
 * in view and what did not load.
 */
export async function readView(
  map: MapLibreMap,
  signal: AbortSignal,
  limit: number,
  ground: string = TERRAIN_SOURCE,
) {
  const failedTiles = watchFailedTiles(map as unknown as RevealMap)
  const whole = await next(map, 'idle', signal, limit)
  // Too far out the map draws no photo: none is credited.
  const far = map.getZoom() < AERIAL_MIN_ZOOM
  const here = far ? [] : servicesIn(footprintOf(map)).map((service) => service.id)
  const again = [ground, ...here.map(aerialSource)].filter(
    (source) => failedTiles(source).length > 0,
  )
  if (again.length > 0) {
    for (const source of again) retryFailedTiles(map as unknown as RevealMap, source)
    await next(map, 'idle', signal, limit)
  }
  return { here, missing: lacking(map, here, !whole, ground) }
}

const textOf = (html: string) =>
  new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''

/**
 * The sources of the picture, as written on it. With their addresses: nothing can be pressed on a
 * printed picture or a video, and OpenStreetMap asks for its own to be written out.
 */
export function creditOf(inView: ReadonlySet<AerialServiceId>) {
  const photos = AERIAL_SERVICES.filter((service) => inView.has(service.id))
  const photo = [...new Set(photos.flatMap((service) => service.credit))].map(textOf).join(', ')
  return [
    `Ubac. Map: ${textOf(BASEMAP_ATTRIBUTION).replace(
      'contributors',
      'contributors (openstreetmap.org/copyright)',
    )}.`,
    `Relief and estimated slope: ${textOf(DEM_ATTRIBUTION)} (mapterhorn.com/attribution).`,
    photo && `Photo from past flights, not today's snow: ${photo}.`,
  ]
    .filter(Boolean)
    .join(' ')
}
