/**
 * Contour lines on the map (spec 011): vector tiles traced in a worker from the elevation the app
 * reads, through `ubac-contour://`. Loaded the first time they are switched on.
 *
 * Widths are fixed: over 3D terrain MapLibre keeps a drawn tile and does not redraw it for a zoom.
 * The interval changes with the tile zoom instead, and the 100 m lines stay where they were.
 */
import { grafit } from '@ubac/design-tokens'
import { addProtocol, type Map as MapLibreMap, removeProtocol } from 'maplibre-gl'
import { CONTOUR_MIN_ZOOM } from '../contours/contours'
import { CONTOUR_SOURCE_LAYER } from '../contours/mvt'
import { CONTOUR_MAX_ZOOM, demTilesFor } from '../contours/tile'
import { ELEVATION_FONT } from '../labels/fonts'
import { PEAK_ELEVATION_SIZE } from '../labels/peak-label'
import type { TileId } from '../slope/core'
import { trackBeforeId } from '../track/track-layer'
import { CONTOUR_LABEL_LAYER, CONTOUR_LINE_LAYER, CONTOUR_SOURCE } from './contour-ids'
import { SLOPE_LAYER } from './slope-layer'

export interface DemInput extends TileId {
  /** A Terrarium image of the tile. */
  data: ArrayBuffer
}

export interface ContourRequest {
  id: number
  tile: TileId
  dems: DemInput[]
}

export type ContourReply = { id: number; data: ArrayBuffer } | { id: number; error: string }

export interface ContourWorker {
  postMessage: (request: ContourRequest, transfer: Transferable[]) => void
  onmessage: ((event: { data: ContourReply }) => void) | null
  onerror: ((event: { message?: string }) => void) | null
  terminate: () => void
}

/**
 * Light lines on the grey relief, dark ones on painted ground: no one neutral reads on both the
 * night relief and the slope or elevation colours.
 */
const lineColour = (painted: boolean) => (painted ? grafit[950] : grafit[400])

export interface ContourLayerOptions {
  /** The view paints the ground: slope, elevation or danger colours. */
  painted: boolean
  /** The relief's own tile, so the lines lie on the ground the map draws. Null: there is none. */
  readDem: (tile: TileId, signal: AbortSignal) => Promise<ArrayBuffer | null>
}

interface Waiting {
  resolve: (data: ArrayBuffer) => void
  reject: (error: Error) => void
}

export function createContourLayer(map: MapLibreMap, options: ContourLayerOptions) {
  const { readDem } = options
  let { painted } = options
  const waiting = new Map<number, Waiting>()
  let worker: ContourWorker | undefined
  let nextId = 0

  const stop = (reason: string) => {
    worker?.terminate()
    worker = undefined
    for (const { reject } of waiting.values()) reject(new Error(reason))
    waiting.clear()
  }

  const start = () => {
    const port = new Worker(new URL('../contours/contour-worker-entry.ts', import.meta.url), {
      type: 'module',
    }) as unknown as ContourWorker
    port.onmessage = ({ data: reply }) => {
      const job = waiting.get(reply.id)
      waiting.delete(reply.id)
      if ('error' in reply) job?.reject(new Error(`Cannot trace contours: ${reply.error}`))
      else job?.resolve(reply.data)
    }
    // The next tile makes a new one.
    port.onerror = (event) => stop(`The contour worker failed: ${event.message ?? 'no message'}`)
    return port
  }

  addProtocol(CONTOUR_SOURCE, async (params, abort) => {
    const match = /:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(params.url)
    if (!match) throw new Error(`Not a contour tile: ${params.url}`)
    const tile = { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) }
    const { signal } = abort
    // A neighbour that cannot be read fails the tile: a line that stops at a border would mislead.
    const dems = (
      await Promise.all(
        demTilesFor(tile).map(async (at) => {
          const data = await readDem(at, signal)
          return data ? [{ ...at, data }] : []
        }),
      )
    ).flat()
    signal.throwIfAborted()
    if (dems.length === 0) return { data: new ArrayBuffer(0) }
    worker ??= start()
    const port = worker
    const data = await new Promise<ArrayBuffer>((resolve, reject) => {
      const id = ++nextId
      waiting.set(id, { resolve, reject })
      port.postMessage(
        { id, tile, dems },
        dems.map((dem) => dem.data),
      )
    })
    return { data }
  })

  const add = () => {
    map.addSource(CONTOUR_SOURCE, {
      type: 'vector',
      tiles: [`${CONTOUR_SOURCE}://{z}/{x}/{y}`],
      minzoom: CONTOUR_MIN_ZOOM,
      maxzoom: CONTOUR_MAX_ZOOM,
    })
    const ids = map.getLayersOrder()
    const overSlope = ids.slice(ids.indexOf(SLOPE_LAYER) + 1)
    const track = ids.filter((id) => id === 'ubac-track-casing' || id === 'ubac-track-line')
    // Under the lines of the basemap, and under the names. The labels go with the other symbols:
    // one among the lines would make the terrain be drawn twice.
    const names = overSlope.find(
      (id) => !id.startsWith('ubac-') && map.getLayer(id)?.type === 'symbol',
    )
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
          'line-opacity': ['case', ['==', ['get', 'index'], 1], 0.85, 0.6],
          'line-width': ['case', ['==', ['get', 'index'], 1], 1.4, 0.7],
        },
      },
      track[0] ?? trackBeforeId(ids),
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
    // The user's line stays over the contours and their figures.
    for (const id of track) map.moveLayer(id, names)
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
      // A map that has been removed has no style left to take them from.
      if (map.style) {
        for (const id of [CONTOUR_LABEL_LAYER, CONTOUR_LINE_LAYER]) {
          if (map.getLayer(id)) map.removeLayer(id)
        }
        if (map.getSource(CONTOUR_SOURCE)) map.removeSource(CONTOUR_SOURCE)
      }
      removeProtocol(CONTOUR_SOURCE)
      stop('The contours were switched off')
    },
  }
}
