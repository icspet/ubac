import { addProtocol } from 'maplibre-gl'
import { PMTiles } from 'pmtiles'
import { MAPTERHORN_PLANET } from '../sources'
import { decodeImage, encodePng } from './browser-image'
import { fetchNeighbours, type SlopeTileDeps, type SlopeTileTiming, type TileId } from './core'

import { createSlopeWorkerPool } from './pool'

export * from './core'

/** Parses `ubac-slope://z/x/y`. */
export function parseSlopeUrl(url: string): TileId {
  const m = /^ubac-slope:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
  if (!m) throw new Error(`Expected ubac-slope://z/x/y, got ${url}`)
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (x >= 2 ** z || y >= 2 ** z) throw new Error(`Tile ${x}/${y} is outside zoom ${z}`)
  return { z, x, y }
}

const archives = new Map<string, PMTiles>()

/** Browser DEM access shared by the slope protocol and the point readout: one archive per URL. */
export function browserDemDeps(demUrl: string = MAPTERHORN_PLANET): SlopeTileDeps {
  let archive = archives.get(demUrl)
  if (!archive) {
    archive = new PMTiles(demUrl)
    archives.set(demUrl, archive)
  }
  const source = archive
  return {
    getTile: async ({ z, x, y }, signal) => (await source.getZxy(z, x, y, signal))?.data,
    decodeImage,
    encodePng,
  }
}

/** Records each tile's timings as `ubac:slope-*` performance measures, read by the perf e2e. */
function recordTiming({ decodeMs, computeMs, encodeMs }: SlopeTileTiming, mainMs: number): void {
  const now = performance.now()
  const steps: [string, number][] = [
    ['decode', decodeMs],
    ['compute', computeMs],
    ['encode', encodeMs],
  ]
  // `main` is what the main thread itself pays per tile: posting the bytes and taking the PNG back.
  steps.push(['main', mainMs])
  for (const [name, duration] of steps) {
    performance.measure(`ubac:slope-${name}`, { start: now - duration, duration })
  }
}

// Two workers keep one tile's compute from queueing behind another's while the map loads
// a screenful, without competing with the render thread on small CPUs.
const WORKERS = 2

/** Registers `ubac-slope://z/x/y`, reading DEM tiles from a PMTiles archive. */
export function registerSlopeProtocol(demUrl: string = MAPTERHORN_PLANET): void {
  const deps = browserDemDeps(demUrl)
  // Compute (Terrarium decode, Horn slope, classify) took 20 ms per tile on the main thread,
  // over the 4 ms of constitution V (T008), so it runs in workers.
  const pool = createSlopeWorkerPool(WORKERS, recordTiming)
  addProtocol('ubac-slope', async (params, abort) => {
    const tile = parseSlopeUrl(params.url)
    // The borders need the 8 neighbours' edge pixels, so all 9 are fetched at once.
    const [bytes, neighbours] = await Promise.all([
      deps.getTile(tile, abort.signal),
      fetchNeighbours(tile, deps.getTile, abort.signal),
    ])
    return { data: await pool.run(tile, bytes, neighbours, abort.signal) }
  })
}
