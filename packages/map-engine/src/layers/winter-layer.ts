/**
 * The drawn winter map on the map (spec 019): a raster source painted from the relief in the paint
 * worker, over the relief and its shading and under the glacier hatch, the lines and the names. The
 * drawing has its own water, so the basemap's goes under it, where it still shows the sea.
 * Loaded when the view is picked and removed when it is left.
 */
import { addProtocol, type Map as MapLibreMap, removeProtocol } from 'maplibre-gl'
import { glacierLayerIds } from '../glacier/layer'
import { reliefImage, slopeClassSource } from '../protocols'
import { type RevealMap, retryFailedTiles } from '../reveal/reveal'
import { createCoverageChecker, type ViewCoverage } from '../slope/coverage'
import type { PaintPort, PaintReply, PaintRequest, WinterJob } from '../slope/paint-worker'
import { createForestSource, type ForestSource } from '../winter/forest-source'
import { createWinterLoader } from '../winter/load'
import {
  FOREST_ATTRIBUTION,
  WINTER_MAX_ZOOM,
  WINTER_MIN_ZOOM,
  WINTER_SOURCE,
} from '../winter/source'
import { workerJobs } from '../worker-jobs'
import { BASEMAP_WATER } from './water'

let forestRead: ForestSource | undefined
/** One for the page, so that the archives' indexes are read once. */
const forestSource = () => {
  forestRead ??= createForestSource()
  return forestRead
}

let checkCoverage: ReturnType<typeof createCoverageChecker> | undefined

/**
 * Whether the winter map is drawn at every `[lng, lat]` point given: it needs both the slope
 * classes and the forest there.
 */
export function winterCoverage(
  points: readonly (readonly [number, number])[],
  signal?: AbortSignal,
): Promise<ViewCoverage> {
  const classes = slopeClassSource()
  if (!classes) return Promise.reject(new Error('registerProtocols has not run'))
  checkCoverage ??= createCoverageChecker({
    hasClassTile: async (tile, signal) => {
      const [slope, wood] = await Promise.all([
        classes.hasClassTile(tile, signal),
        forestSource().has(tile, signal),
      ])
      return wood ? slope : 'no-data'
    },
    // What the slope layer reads says nothing of the forest.
    onCoverage: () => () => {},
  })
  return checkCoverage(points, signal)
}

export function createWinterLayer(map: MapLibreMap) {
  const classes = slopeClassSource()
  if (!classes) throw new Error('registerProtocols has not run')
  const draw = workerJobs<WinterJob>(
    () =>
      new Worker(new URL('../slope/paint-worker-entry.ts', import.meta.url), {
        type: 'module',
      }) as unknown as PaintPort<PaintRequest, PaintReply>,
    { cannot: 'Cannot draw the winter map', failed: 'The winter worker failed' },
  )
  const load = createWinterLoader({
    classes,
    forest: forestSource(),
    relief: reliefImage,
    draw: (job, signal) => {
      const read = [job.centre, job.classes, job.forest, ...Object.values(job.sides)]
      if (job.base) read.push(job.base.centre, ...Object.values(job.base.around))
      return draw(
        job,
        signal,
        read.filter((bytes) => bytes !== undefined),
      )
    },
  })
  addProtocol(WINTER_SOURCE, async (params, abort) => ({
    data: await load(params.url, abort.signal),
  }))
  /** The layer that was over the water, to put it back under it. */
  let overWater: string | undefined
  const add = () => {
    map.addSource(WINTER_SOURCE, {
      type: 'raster',
      tiles: [`${WINTER_SOURCE}://{z}/{x}/{y}`],
      tileSize: 512,
      minzoom: WINTER_MIN_ZOOM,
      maxzoom: WINTER_MAX_ZOOM,
      attribution: FOREST_ATTRIBUTION,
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
    /** Asks again for the tiles that failed. */
    retry: () => retryFailedTiles(map as unknown as RevealMap, WINTER_SOURCE),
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
