/**
 * Contour lines on the map (spec 011): vector tiles traced in a worker from the elevation the app
 * reads, through `ubac-contour://`. Loaded the first time they are switched on.
 *
 * Widths are fixed: over 3D terrain MapLibre keeps a drawn tile and does not redraw it for a zoom.
 * The interval changes with the tile zoom instead: the 20 m lines come in, finer, between those of
 * 100 m, which stay where they were and as wide as they were.
 */
import { grafit } from '@ubac/design-tokens'
import {
  addProtocol,
  type ExpressionSpecification,
  type Map as MapLibreMap,
  removeProtocol,
} from 'maplibre-gl'
import { CONTOUR_MIN_ZOOM } from '../contours/contours'
import { CONTOUR_SOURCE_LAYER } from '../contours/mvt'
import { CONTOUR_MAX_ZOOM, demTilesFor, ownDemTile } from '../contours/tile'
import { ELEVATION_FONT } from '../labels/fonts'
import { PEAK_ELEVATION_SIZE } from '../labels/peak-label'
import { type RevealMap, watchFailedTiles } from '../reveal/reveal'
import type { TileId } from '../slope/core'
import { workerJobs } from '../worker-jobs'
import { firstAboveSlope, firstName, SLOPE_LAYER } from './slope-layer'

export const CONTOUR_SOURCE = 'ubac-contour'
export const CONTOUR_LINE_LAYER = 'ubac-contour-line'
export const CONTOUR_LABEL_LAYER = 'ubac-contour-label'

/** An elevation tile as the relief has it: a Terrarium image, `coarse` when it was upsampled. */
export interface ReliefImage {
  data: ArrayBuffer
  coarse: boolean
}

export interface TraceJob {
  tile: TileId
  dems: (TileId & ReliefImage)[]
  /** The elevation of the tile itself, not of a neighbour, was upsampled. */
  coarse: boolean
}

const isMultiple = (metres: number): ExpressionSpecification => [
  '==',
  ['%', ['get', 'ele'], metres],
  0,
]

/** By the height of a line, the same at every zoom: of each 500 m, of each 100 m, of the others. */
const byHeight = (of500: number, of100: number, others: number): ExpressionSpecification => [
  'case',
  isMultiple(500),
  of500,
  isMultiple(100),
  of100,
  others,
]

/**
 * Light lines on the grey relief, dark ones on painted ground: no one neutral reads on both the
 * night relief and the slope or elevation colours.
 */
const lineColour = (painted: boolean) => (painted ? grafit[950] : grafit[400])

export interface ContourLayerOptions {
  /** The view paints the ground: slope, elevation or danger colours. */
  painted: boolean
  /** The relief's own tile, so the lines lie on the ground the map draws. Null: there is none. */
  readDem: (tile: TileId, signal: AbortSignal) => Promise<ReliefImage | null>
  /** Whether a tile in view has no lines because its elevation could not be read. */
  onMissing?: (missing: boolean) => void
}

export function createContourLayer(map: MapLibreMap, options: ContourLayerOptions) {
  const { readDem } = options
  let { painted } = options
  const trace = workerJobs<TraceJob>(
    () =>
      new Worker(new URL('../contours/contour-worker-entry.ts', import.meta.url), {
        type: 'module',
      }) as unknown as ReturnType<Parameters<typeof workerJobs<TraceJob>>[0]>,
    { cannot: 'Cannot trace contours', failed: 'The contour worker failed' },
  )
  const load = async (params: { url: string }, abort: AbortController) => {
    const match = /:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url)
    if (!match) throw new Error(`Not a contour tile: ${params.url}`)
    const tile = { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) }
    const { signal } = abort
    // A neighbour that cannot be read fails the tile: a line that stops at a border would mislead.
    const dems = (
      await Promise.all(
        demTilesFor(tile).map(async (at) => {
          const image = await readDem(at, signal)
          return image ? [{ ...at, ...image }] : []
        }),
      )
    ).flat()
    signal.throwIfAborted()
    if (dems.length === 0) return { data: new ArrayBuffer(0) }
    // The others only lend their edges.
    const own = ownDemTile(tile)
    const coarse = dems.some((dem) => dem.x === own.x && dem.y === own.y && dem.coarse)
    const data = await trace(
      { tile, dems, coarse },
      signal,
      dems.map((dem) => dem.data),
    )
    return { data }
  }
  addProtocol(CONTOUR_SOURCE, load)

  const failedTiles = watchFailedTiles(map as unknown as RevealMap)
  let missing = false
  // A tile that is read later, or leaves the view, is no longer in the list.
  const tell = () => {
    const now = failedTiles(CONTOUR_SOURCE).length > 0
    if (now === missing) return
    missing = now
    options.onMissing?.(now)
  }
  map.on('error', tell)
  map.on('idle', tell)

  const add = () => {
    map.addSource(CONTOUR_SOURCE, {
      type: 'vector',
      tiles: [`${CONTOUR_SOURCE}://{z}/{x}/{y}`],
      minzoom: CONTOUR_MIN_ZOOM,
      maxzoom: CONTOUR_MAX_ZOOM,
    })
    const ids = map.getLayersOrder()
    // The lines go under the user's line, or else under those of the basemap. The figures go with
    // the other symbols, under the names: one among the lines would make the terrain be drawn twice.
    const under = ids.includes('ubac-track-casing') ? 'ubac-track-casing' : firstAboveSlope(ids)
    const names = firstName(map)
    const shared = { source: CONTOUR_SOURCE, 'source-layer': CONTOUR_SOURCE_LAYER } as const
    map.addLayer(
      {
        ...shared,
        id: CONTOUR_LINE_LAYER,
        type: 'line',
        minzoom: CONTOUR_MIN_ZOOM,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': lineColour(painted),
          // Over 3D terrain only the first frame of a transition would be drawn.
          'line-color-transition': { duration: 0, delay: 0 },
          'line-opacity': byHeight(0.85, 0.65, 0.4),
          'line-width': byHeight(1.4, 0.9, 0.55),
        },
      },
      under,
    )
    map.addLayer(
      {
        ...shared,
        id: CONTOUR_LABEL_LAYER,
        type: 'symbol',
        minzoom: CONTOUR_MIN_ZOOM,
        filter: ['==', ['get', 'index'], 1],
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 220,
          'text-field': ['concat', ['to-string', ['get', 'ele']], ' m'],
          'text-font': [ELEVATION_FONT],
          'text-size': PEAK_ELEVATION_SIZE,
          // The lines wind: a tighter limit leaves most of them without a figure.
          'text-max-angle': 60,
          // At its own size near and far, on a tilted map too.
          'text-pitch-alignment': 'viewport',
          'text-padding': 2,
        },
        paint: {
          'text-color': grafit[100],
          'text-halo-color': grafit[950],
          'text-halo-width': 1.5,
        },
      },
      names,
    )
  }

  if (map.getLayer(SLOPE_LAYER)) add()
  else map.once('style.load', add)

  return {
    setPainted(next: boolean) {
      painted = next
      if (map.getLayer(CONTOUR_LINE_LAYER)) {
        map.setPaintProperty(CONTOUR_LINE_LAYER, 'line-color', lineColour(painted))
      }
    },
    destroy() {
      map.off('style.load', add)
      map.off('error', tell)
      map.off('idle', tell)
      // A map that has been removed has no style left to take them from.
      if (map.style) {
        for (const id of [CONTOUR_LABEL_LAYER, CONTOUR_LINE_LAYER]) {
          if (map.getLayer(id)) map.removeLayer(id)
        }
        if (map.getSource(CONTOUR_SOURCE)) map.removeSource(CONTOUR_SOURCE)
      }
      removeProtocol(CONTOUR_SOURCE)
      trace.stop('The contours were switched off')
    },
  }
}
