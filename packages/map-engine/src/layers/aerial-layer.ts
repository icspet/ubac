/**
 * The aerial photo on the map (spec 013): one raster source and layer for each service, over the
 * relief and its shading and under the lines and names. Added when the view is picked and removed
 * when it is left, so that nothing is asked of the services in any other view.
 */
import { addProtocol, type Map as MapLibreMap, removeProtocol } from 'maplibre-gl'
import { coverageOf } from '../aerial/area'
import { clipClient } from '../aerial/clip-worker'
import { AERIAL_IMAGE_SIZE } from '../aerial/image'
import { AERIAL_PROTOCOL, createAerialLoader, type FetchPhoto } from '../aerial/load'
import {
  AERIAL_MIN_ZOOM,
  AERIAL_SERVICES,
  type AerialServiceId,
  aerialService,
} from '../aerial/services'
import { mapWorker } from '../map-worker'
import { type RevealMap, retryFailedTiles, watchFailedTiles } from '../reveal/reveal'
import type { TileId } from '../slope/core'
import { SLOPE_LAYER } from './slope-layer'
import { BASEMAP_WATER } from './water'

export const aerialSource = (id: AerialServiceId) => `ubac-aerial-${id}`

/** The zoom at which the photo has faded in. */
const FULL_ZOOM = AERIAL_MIN_ZOOM + 0.5

/**
 * Two photo pixels for each screen point, which is all the relief's textures can hold: finer tiles
 * are three times the download for the same picture. Coarser ones blur, and
 * bring nearer the satellite images that the services give from afar (`photoFrom`).
 */
const TILE_SIZE = AERIAL_IMAGE_SIZE / 2

/**
 * How fast the photo gets coarser towards the horizon of a tilted map (MapLibre's own is 9.314 and
 * 3). Slower, so that the ridges behind the one in the middle are photo and not satellite.
 */
const DISTANCE_DETAIL = { maxZoomLevelsOnScreen: 7, tileCountMaxMinRatio: 3 }

function addSource(map: MapLibreMap, id: AerialServiceId, maxzoom: number) {
  const source = aerialSource(id)
  map.addSource(source, {
    type: 'raster',
    tiles: [`${AERIAL_PROTOCOL}://${id}/{z}/{x}/{y}`],
    tileSize: TILE_SIZE,
    minzoom: AERIAL_MIN_ZOOM,
    maxzoom,
  })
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
    SLOPE_LAYER,
  )
  setDetail(map, source)
}

function setDetail(map: MapLibreMap, source: string) {
  const { maxZoomLevelsOnScreen, tileCountMaxMinRatio } = DISTANCE_DETAIL
  map.setSourceTileLodParams(maxZoomLevelsOnScreen, tileCountMaxMinRatio, source)
}

/** MapLibre's tile manager of a source: not public API, so every part may be missing. */
interface TileManager {
  getVisibleCoordinates?: () => { canonical: TileId }[]
}

/** Whether a tile with ground of the service is on the map. In doubt, it is. */
function hasPhoto(map: MapLibreMap, id: AerialServiceId): boolean {
  const style = map.style as unknown as { tileManagers?: Record<string, TileManager> }
  const shown = style.tileManagers?.[aerialSource(id)]?.getVisibleCoordinates?.()
  const { area } = aerialService(id)
  return shown?.some(({ canonical }) => coverageOf(area, canonical) !== 'outside') ?? true
}

/** The worker and the protocol, one for every map with the photo: MapLibre has one of each name. */
let photo: { users: number; stop: () => void } | undefined

/** Exported for its test. Has the photo read with `fetchPhoto` until the last map that asked gives it back. */
export function sharePhoto(fetchPhoto: FetchPhoto): () => void {
  if (!photo) {
    const worker = clipClient(() => mapWorker('photo'))
    const load = createAerialLoader({ fetchPhoto, draw: worker.draw })
    addProtocol(AERIAL_PROTOCOL, async (params, abort) => ({
      data: await load(params.url, abort.signal),
    }))
    photo = {
      users: 0,
      stop() {
        removeProtocol(AERIAL_PROTOCOL)
        worker.stop()
      },
    }
  }
  const mine = photo
  mine.users++
  let mapHasIt = true
  return () => {
    if (!mapHasIt) return
    mapHasIt = false
    mine.users--
    if (mine.users > 0) return
    mine.stop()
    photo = undefined
  }
}

export function createAerialLayer(map: MapLibreMap, fetchPhoto: FetchPhoto) {
  const giveBack = sharePhoto(fetchPhoto)
  const revealMap = map as unknown as RevealMap
  const failedTiles = watchFailedTiles(revealMap)
  /** The layer that was over the water, to put it back under it. */
  let overWater: string | undefined
  const add = () => {
    for (const { id, maxzoom } of AERIAL_SERVICES) addSource(map, id, maxzoom)
    const order = map.getLayersOrder()
    overWater = order[order.indexOf(BASEMAP_WATER.at(-1) as string) + 1]
    const photo = aerialSource((AERIAL_SERVICES[0] as (typeof AERIAL_SERVICES)[number]).id)
    for (const layer of BASEMAP_WATER) map.moveLayer(layer, photo)
  }
  /** The style rebuilt after the graphics were lost has the sources, without their detail. */
  const rebuilt = () => {
    for (const { id } of AERIAL_SERVICES) {
      if (map.getSource(aerialSource(id))) setDetail(map, aerialSource(id))
    }
  }
  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)
  map.on('style.load', rebuilt)

  return {
    /** A tile of the service in view failed and is still blank. */
    failed: (id: AerialServiceId) => failedTiles(aerialSource(id)).length > 0,
    hasPhoto: (id: AerialServiceId) => hasPhoto(map, id),
    /** Asks a service again for the tiles that failed, leaving the others as they are. */
    retry: (id: AerialServiceId) => retryFailedTiles(revealMap, aerialSource(id)),
    destroy() {
      map.off('style.load', add)
      map.off('style.load', rebuilt)
      // A map that has been removed has no style left to take them from.
      if (map.style && map.getSource(aerialSource('pnoa'))) {
        for (const layer of BASEMAP_WATER) map.moveLayer(layer, overWater)
        for (const { id } of AERIAL_SERVICES) {
          map.removeLayer(aerialSource(id))
          map.removeSource(aerialSource(id))
        }
      }
      giveBack()
    },
  }
}
