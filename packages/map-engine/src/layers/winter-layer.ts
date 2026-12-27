/**
 * The drawn winter map on the map (spec 019): a raster source painted from the relief in the paint
 * worker, over the relief and its shading and under the glacier hatch, the lines and the names.
 * Loaded when the view is picked and removed when it is left.
 */
import { addProtocol, type Map as MapLibreMap, removeProtocol } from 'maplibre-gl'
import { glacierLayerIds } from '../glacier/layer'
import { reliefImage, slopeClassSource } from '../protocols'
import { type RevealMap, retryFailedTiles, watchFailedTiles } from '../reveal/reveal'
import type { PaintPort, PaintReply, PaintRequest, WinterJob } from '../slope/paint-worker'
import { createWinterLoader } from '../winter/load'
import { workerJobs } from '../worker-jobs'
import { BASEMAP_WATER } from './water'

export const WINTER_SOURCE = 'ubac-winter'
/** Zooms the winter map is painted at. Under the first it is not, over the last it is enlarged. */
export const WINTER_MIN_ZOOM = 9
export const WINTER_MAX_ZOOM = 15

export function createWinterLayer(map: MapLibreMap) {
  const draw = workerJobs<WinterJob>(
    () =>
      new Worker(new URL('../slope/paint-worker-entry.ts', import.meta.url), {
        type: 'module',
      }) as unknown as PaintPort<PaintRequest, PaintReply>,
    { cannot: 'Cannot draw the winter map', failed: 'The winter worker failed' },
  )
  const load = createWinterLoader({
    covered: async (tile, signal) => {
      const classes = slopeClassSource()
      if (!classes) throw new Error('registerProtocols has not run')
      return (await classes.hasClassTile(tile, signal)) === 'data'
    },
    relief: reliefImage,
    draw: (job, signal) =>
      draw(job, signal, [job.centre, ...(Object.values(job.sides) as ArrayBuffer[])]),
  })
  addProtocol(WINTER_SOURCE, async (params, abort) => ({
    data: await load(params.url, abort.signal),
  }))
  const revealMap = map as unknown as RevealMap
  const failedTiles = watchFailedTiles(revealMap)
  /** The layer that was over the water, to put it back under it. */
  let overWater: string | undefined
  const add = () => {
    map.addSource(WINTER_SOURCE, {
      type: 'raster',
      tiles: [`${WINTER_SOURCE}://{z}/{x}/{y}`],
      tileSize: 512,
      minzoom: WINTER_MIN_ZOOM,
      maxzoom: WINTER_MAX_ZOOM,
    })
    map.addLayer(
      { id: WINTER_SOURCE, type: 'raster', source: WINTER_SOURCE, minzoom: WINTER_MIN_ZOOM },
      glacierLayerIds()[0],
    )
    const order = map.getLayersOrder()
    overWater = order[order.indexOf(BASEMAP_WATER.at(-1) as string) + 1]
    for (const layer of BASEMAP_WATER) map.moveLayer(layer, WINTER_SOURCE)
  }
  if (map.getLayer(glacierLayerIds()[0] as string)) add()
  else map.once('style.load', add)

  return {
    /** A tile in view failed and is still blank. */
    failed: () => failedTiles(WINTER_SOURCE).length > 0,
    retry: () => retryFailedTiles(revealMap, WINTER_SOURCE),
    destroy() {
      map.off('style.load', add)
      // A map that has been removed has no style left to take them from.
      if (map.style && map.getSource(WINTER_SOURCE)) {
        for (const layer of BASEMAP_WATER) map.moveLayer(layer, overWater)
        map.removeLayer(WINTER_SOURCE)
        map.removeSource(WINTER_SOURCE)
      }
      removeProtocol(WINTER_SOURCE)
      draw.stop('The winter view was left')
    },
  }
}
