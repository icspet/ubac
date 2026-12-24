/**
 * The page's end of following paths. It reads the tiles from the basemap archive, which the page
 * can already read, so that the worker carries no archive reader; the worker decodes them and
 * searches. The points stay in the browser: what the server sees is which tiles are asked for.
 */
import { shareTiles, type TileLoader } from '../shared-tiles'
import { metresBetween } from '../track/line'
import type { TrackPosition } from '../track/track-layer'
import { type JobPort, workerJobs } from '../worker-jobs'
import { type Followed, tilesBetween } from './follow'
import { PATHS_ZOOM } from './plane'
import type { PathTile } from './roads'
import { MAX_STRAIGHT_M } from './route'
import type { PathsJob, PathsReply, PathsRequest } from './worker'

/** The least read around the two points; more for points far apart. */
const MARGIN_M = 500
/** The most read around them, when the way leaves what was first read. */
const MAX_MARGIN_M = 3000
/** Tiles kept for the next search, as read from the archive. */
const KEPT_BYTES = 4 * 1024 * 1024

/** The part of a `PMTiles` that is used. */
export interface Archive {
  getZxy: (
    z: number,
    x: number,
    y: number,
    signal?: AbortSignal,
  ) => Promise<{ data: ArrayBuffer } | undefined>
}

const createPathsWorker = (): JobPort<PathsRequest, PathsReply> =>
  new Worker(new URL('./worker-entry.ts', import.meta.url), {
    type: 'module',
  }) as unknown as JobPort<PathsRequest, PathsReply>

/**
 * How much has to be read around the two points to trust an answer. A way shorter than the one
 * found stays within half the short side of an ellipse around the two points.
 */
function marginFor(found: Followed, straight: number): number {
  if (found.ok) return Math.sqrt(Math.max(0, found.pathM ** 2 - straight ** 2)) / 2
  return found.reason === 'no-path' ? 0 : MAX_MARGIN_M
}

/**
 * `find` rejects when the paths cannot be read, which is not the same as there being none, and
 * when `signal` aborts.
 */
export function pathFinder({
  openArchive,
  createWorker = createPathsWorker,
}: {
  openArchive: () => Archive
  createWorker?: () => JobPort<PathsRequest, PathsReply>
}) {
  const run = workerJobs<PathsJob, Followed>(createWorker, {
    cannot: 'Cannot find a path',
    failed: 'The paths worker failed',
  })
  let archive: Archive | undefined

  const load: TileLoader = async (key, signal) => {
    archive ??= openArchive()
    const current = archive
    const [x, y] = key.split('/').map(Number) as [number, number]
    try {
      const tile = await current.getZxy(PATHS_ZOOM, x, y, signal)
      return { data: tile ? new Uint8Array(tile.data) : null }
    } catch (error) {
      // PMTiles keeps a failed header for good: the next search opens the archive again.
      if (!signal.aborted && archive === current) archive = undefined
      const cause = error instanceof Error ? error.message : String(error)
      throw new Error(`Cannot read the paths tile ${PATHS_ZOOM}/${key}: ${cause}`)
    }
  }
  const read = shareTiles(load, KEPT_BYTES)

  async function search(
    from: TrackPosition,
    to: TrackPosition,
    margin: number,
    signal: AbortSignal,
  ) {
    // The first failure stops the other reads.
    const stop = new AbortController()
    const either = AbortSignal.any([signal, stop.signal])
    const tiles = await Promise.all(
      tilesBetween(from, to, margin).map(async ({ x, y }): Promise<PathTile | undefined> => {
        try {
          const { data } = await read(`${x}/${y}`, either)
          return data ? { x, y, data: data.buffer as ArrayBuffer } : undefined
        } catch (error) {
          stop.abort()
          throw error
        }
      }),
    )
    const found = tiles.filter((tile) => tile !== undefined)
    return run(
      { tiles: found, from, to },
      signal,
      found.map((tile) => tile.data),
    )
  }

  return {
    async find(from: TrackPosition, to: TrackPosition, signal: AbortSignal): Promise<Followed> {
      const straight = metresBetween(from, to)
      if (straight > MAX_STRAIGHT_M) return { ok: false, reason: 'too-far' }
      const margin = Math.max(MARGIN_M, straight / 4)
      const found = await search(from, to, margin, signal)
      const needed = Math.min(marginFor(found, straight), MAX_MARGIN_M)
      return needed > margin ? search(from, to, needed, signal) : found
    },
    stop: () => run.stop('Following paths was left'),
  }
}
