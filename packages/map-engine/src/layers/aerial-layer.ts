/**
 * The aerial photo on the map (spec 013): one raster source and layer for each service, over the
 * relief and its shading and under the lines and names. Added when the view is picked and removed
 * when it is left, so that nothing is asked of the services in any other view.
 */
import { addProtocol, type Map as MapLibreMap, removeProtocol } from 'maplibre-gl'
import { clipClient } from '../aerial/clip-worker'
import {
  AERIAL_PROTOCOL,
  AERIAL_TILE_SIZE,
  createAerialLoader,
  type FetchPhoto,
} from '../aerial/load'
import { AERIAL_MIN_ZOOM, AERIAL_SERVICES, type AerialServiceId } from '../aerial/services'
import { SLOPE_LAYER } from './slope-layer'

export const aerialSource = (id: AerialServiceId) => `ubac-aerial-${id}`

/** The zoom at which the photo has faded in. */
const FULL_ZOOM = AERIAL_MIN_ZOOM + 0.5

/** The basemap's water is a dark wash: over the photo it would hide the lake it marks. */
const HIDDEN_OVER_PHOTO = ['basemap-water', 'basemap-rivers']

function addSource(map: MapLibreMap, id: AerialServiceId, maxzoom: number) {
  const source = aerialSource(id)
  map.addSource(source, {
    type: 'raster',
    tiles: [`${AERIAL_PROTOCOL}://${id}/{z}/{x}/{y}`],
    tileSize: AERIAL_TILE_SIZE,
    minzoom: AERIAL_MIN_ZOOM,
    maxzoom,
  })
  // Under the slope, and under the photo of any service listed after this one.
  const after = AERIAL_SERVICES.slice(AERIAL_SERVICES.findIndex((s) => s.id === id) + 1)
  const before = after.map((s) => aerialSource(s.id)).find((layer) => map.getLayer(layer))
  map.addLayer(
    {
      id: source,
      type: 'raster',
      source,
      minzoom: AERIAL_MIN_ZOOM,
      paint: {
        'raster-opacity': ['interpolate', ['linear'], ['zoom'], AERIAL_MIN_ZOOM, 0, FULL_ZOOM, 1],
      },
    },
    before ?? SLOPE_LAYER,
  )
}

function removeSource(map: MapLibreMap, id: AerialServiceId) {
  const source = aerialSource(id)
  if (map.getLayer(source)) map.removeLayer(source)
  if (map.getSource(source)) map.removeSource(source)
}

function showWater(map: MapLibreMap, visible: boolean) {
  for (const layer of HIDDEN_OVER_PHOTO) {
    map.setLayoutProperty(layer, 'visibility', visible ? 'visible' : 'none')
  }
}

export function createAerialLayer(map: MapLibreMap, fetchPhoto: FetchPhoto) {
  const worker = clipClient(
    () =>
      new Worker(new URL('../aerial/clip-worker-entry.ts', import.meta.url), {
        type: 'module',
      }) as unknown as ReturnType<Parameters<typeof clipClient>[0]>,
  )
  const load = createAerialLoader({ fetchPhoto, cut: worker.cut })
  addProtocol(AERIAL_PROTOCOL, async (params, abort) => ({
    data: await load(params.url, abort.signal),
  }))
  const add = () => {
    for (const { id, maxzoom } of AERIAL_SERVICES) addSource(map, id, maxzoom)
    showWater(map, false)
  }
  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)

  return {
    /** Asks a service again for the tiles in view, after a failure. */
    retry(id: AerialServiceId) {
      const service = AERIAL_SERVICES.find((s) => s.id === id)
      if (!service || !map.getSource(aerialSource(id))) return
      // MapLibre keeps a failed tile: only a new source reads it again.
      removeSource(map, id)
      addSource(map, id, service.maxzoom)
    },
    destroy() {
      map.off('style.load', add)
      // A map that has been removed has no style left to take them from.
      if (map.style && map.getLayer(SLOPE_LAYER)) {
        for (const { id } of AERIAL_SERVICES) removeSource(map, id)
        showWater(map, true)
      }
      removeProtocol(AERIAL_PROTOCOL)
      worker.stop()
    },
  }
}
