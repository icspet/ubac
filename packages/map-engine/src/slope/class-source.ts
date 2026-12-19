import { EtagMismatch, findTile, PMTiles, zxyToTileId } from 'pmtiles'
import type { TileId } from './core'
import { isNotFound } from './not-found'
import { SLOPE_PYRAMID_ZOOM } from './zooms'

/** Zoom of the tile that names a region archive, `slope-6-X-Y.pmtiles` (as Mapterhorn's). */
export const SLOPE_REGION_ZOOM = 6

/** Deepest level of the archives (slope computed on z13 DEM tiles); MapLibre overzooms above. */
export const SLOPE_BASE_ZOOM = 13

/** Where the dev and preview servers serve `UBAC_SLOPE_DIR` (vite-plugin-slope-data). */
export const DEFAULT_SLOPE_BASE_URL = '/slope-data/'

/**
 * `data`: the archive has this tile (it may be all "under 30 degrees").
 * `no-data`: the region has no archive, or the archive has no such tile. Nothing is known about
 * the ground there, so it must never be shown as flat (constitution I); T031 says so in the legend.
 */
export type SlopeCoverage = 'data' | 'no-data'

/**
 * `error`: the layer's read of the tile failed. MapLibre does not retry an errored raster tile,
 * so the tile stays blank, and the view must show the message until a later read succeeds.
 */
export interface CoverageEvent {
  tile: TileId
  coverage: SlopeCoverage | 'error'
}

export type ClassTile = { coverage: 'data'; data: ArrayBuffer } | { coverage: 'no-data' }

/** The part of PMTiles the source uses, so tests can stand in an archive. */
export interface ClassArchive {
  getHeader: () => Promise<unknown>
  getZxy: (
    z: number,
    x: number,
    y: number,
    signal?: AbortSignal,
  ) => Promise<{ data: ArrayBuffer } | undefined>
  /** Whether the archive has the tile, read from its directories only: no tile bytes. */
  hasZxy: (z: number, x: number, y: number, signal?: AbortSignal) => Promise<boolean>
}

/** Deepest directory chain PMTiles follows (root, then up to three levels of leaves). */
const MAX_DIRECTORY_DEPTH = 3

/**
 * A `ClassArchive` over a PMTiles instance. `hasZxy` walks the same directories as `getZxy`
 * (through the instance's cache, so they are fetched once) and stops at the entry, so the tile's
 * bytes are never requested.
 */
export function pmtilesArchive(pmtiles: PMTiles): ClassArchive {
  const lookup = async (z: number, x: number, y: number, signal?: AbortSignal) => {
    const tileId = zxyToTileId(z, x, y)
    const header = await pmtiles.getHeader()
    signal?.throwIfAborted()
    if (z < header.minZoom || z > header.maxZoom) return false
    let offset = header.rootDirectoryOffset
    let length = header.rootDirectoryLength
    for (let depth = 0; depth <= MAX_DIRECTORY_DEPTH; depth++) {
      const entries = await pmtiles.cache.getDirectory(
        pmtiles.source,
        offset,
        length,
        header,
        signal,
      )
      signal?.throwIfAborted()
      const entry = findTile(entries, tileId)
      if (!entry) return false
      if (entry.runLength > 0) return true
      offset = header.leafDirectoryOffset + entry.offset
      length = entry.length
    }
    throw new Error('Maximum directory depth exceeded')
  }
  return {
    getHeader: () => pmtiles.getHeader(),
    getZxy: (z, x, y, signal) => pmtiles.getZxy(z, x, y, signal),
    hasZxy: async (z, x, y, signal) => {
      try {
        return await lookup(z, x, y, signal)
      } catch (error) {
        // The archive changed under the cache: PMTiles' own `getZxy` reloads and retries once.
        if (!(error instanceof EtagMismatch)) throw error
        await pmtiles.cache.invalidate(pmtiles.source)
        return lookup(z, x, y, signal)
      }
    },
  }
}

export interface ClassSourceOptions {
  /** Folder URL of the `slope-6-X-Y.pmtiles` archives. Empty or unset: `/slope-data/`. */
  baseUrl?: string | undefined
  /** Opens an archive. Called once per URL while the archive stays usable. */
  openArchive?: (url: string) => ClassArchive
}

/** Parses `ubac-slope://z/x/y`. The source never asks below Zp, where the archives hold nothing. */
export function parseClassUrl(url: string): TileId {
  const m = /^ubac-slope:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
  if (!m) throw new Error(`Expected ubac-slope://z/x/y, got ${url}`)
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (x >= 2 ** z || y >= 2 ** z) throw new Error(`Tile ${x}/${y} is outside zoom ${z}`)
  assertInPyramid(z)
  return { z, x, y }
}

/**
 * Below Zp the archives hold no tiles by design, so "no data" there would be a lie about
 * coverage: such a request is a caller error and throws.
 */
function assertInPyramid(z: number): void {
  if (z < SLOPE_PYRAMID_ZOOM)
    throw new Error(`Zoom ${z} is below the class pyramid (Zp ${SLOPE_PYRAMID_ZOOM})`)
}

/** The tile of the archives that covers `tile`: itself, or its z13 parent above z13. */
export function archiveTile(tile: TileId): TileId {
  const shift = tile.z - SLOPE_BASE_ZOOM
  if (shift <= 0) return tile
  return { z: SLOPE_BASE_ZOOM, x: tile.x >> shift, y: tile.y >> shift }
}

/** URL of the region archive that holds a tile: `X = x >> (z - 6)`, `Y = y >> (z - 6)`. */
export function classArchiveUrl(baseUrl: string, { z, x, y }: TileId): string {
  const shift = z - SLOPE_REGION_ZOOM
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return `${base}slope-${SLOPE_REGION_ZOOM}-${x >> shift}-${y >> shift}.pmtiles`
}

/**
 * Class tiles from the precomputed `slope-6-X-Y.pmtiles` archives, one PMTiles instance per
 * archive. A tile that exists comes back as its bytes, untouched (no decode on the main
 * thread). A region with no archive (404 on its header, not asked again) or a missing tile is
 * `no-data`. Any other failure rejects, and the archive is opened afresh on the next request,
 * because PMTiles keeps a failed header read for good.
 */
export function createClassSource(options: ClassSourceOptions = {}) {
  const baseUrl = options.baseUrl || DEFAULT_SLOPE_BASE_URL
  const open = options.openArchive ?? ((url: string) => pmtilesArchive(new PMTiles(url)))
  const archives = new Map<string, ClassArchive>()
  const absent = new Set<string>()
  const listeners = new Set<(event: CoverageEvent) => void>()

  const archive = (url: string) => {
    let a = archives.get(url)
    if (!a) {
      a = open(url)
      archives.set(url, a)
    }
    return a
  }

  /** Forgets a failed instance, unless a newer one has already replaced it. */
  const drop = (url: string, instance: ClassArchive) => {
    if (archives.get(url) === instance) archives.delete(url)
  }

  /**
   * Runs `operation` on the archive that holds `tile`. A region with no archive (404 on its
   * header) gives `missing` without calling it.
   */
  async function inArchive<T>(
    tile: TileId,
    signal: AbortSignal | undefined,
    missing: T,
    operation: (archive: ClassArchive) => Promise<T>,
  ): Promise<T> {
    signal?.throwIfAborted()
    const url = classArchiveUrl(baseUrl, tile)
    if (absent.has(url)) return missing
    const instance = archive(url)
    try {
      try {
        await instance.getHeader()
      } catch (error) {
        if (!isNotFound(error)) throw error
        absent.add(url)
        drop(url, instance)
        return missing
      }
      return await operation(instance)
    } catch (error) {
      signal?.throwIfAborted()
      drop(url, instance)
      throw error
    }
  }

  const read = (tile: TileId, signal?: AbortSignal) =>
    inArchive<ArrayBuffer | undefined>(tile, signal, undefined, async (a) => {
      return (await a.getZxy(tile.z, tile.x, tile.y, signal))?.data
    })

  const exists = (tile: TileId, signal?: AbortSignal) =>
    inArchive(tile, signal, false, (a) => a.hasZxy(tile.z, tile.x, tile.y, signal))

  const emit = (event: CoverageEvent) => {
    for (const listener of listeners) {
      // A broken listener must not cost the map its tile.
      try {
        listener(event)
      } catch (error) {
        console.error(error)
      }
    }
  }

  async function fetchTile(tile: TileId, signal: AbortSignal): Promise<ClassTile> {
    const data = await read(tile, signal)
    const result: ClassTile = data ? { coverage: 'data', data } : { coverage: 'no-data' }
    emit({ tile, coverage: result.coverage })
    return result
  }

  async function lookupTile(tile: TileId, signal: AbortSignal): Promise<SlopeCoverage> {
    // No coverage event: a lookup resolving late must not clear the `error` of a layer read that
    // failed meanwhile. The caller decides what to remember.
    return (await exists(tile, signal)) ? 'data' : 'no-data'
  }

  interface Inflight<T> {
    promise: Promise<T>
    abort: AbortController
    waiters: number
  }
  /** Reads in flight, by archive tile: the layer and a coverage check never fetch one twice. */
  const inflight = new Map<string, Inflight<ClassTile>>()
  /** Directory lookups in flight, by archive tile. */
  const lookups = new Map<string, Inflight<SlopeCoverage>>()

  /**
   * Joins the read of `tile` that is in flight, or starts it. The read is aborted only when every
   * caller that joined has aborted, so one caller leaving does not fail the others.
   */
  function shared<T>(
    inflight: Map<string, Inflight<T>>,
    start: (tile: TileId, signal: AbortSignal) => Promise<T>,
    tile: TileId,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted()
    const key = `${tile.z}/${tile.x}/${tile.y}`
    let entry = inflight.get(key)
    if (!entry) {
      const abort = new AbortController()
      const created = {
        abort,
        waiters: 0,
        promise: start(tile, abort.signal).finally(() => {
          if (inflight.get(key) === created) inflight.delete(key)
        }),
      }
      // Callers handle the failure; this keeps it from being reported as unhandled if all left.
      created.promise.catch(() => {})
      inflight.set(key, created)
      entry = created
    }
    const joined = entry
    joined.waiters++
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        if (--joined.waiters === 0) {
          if (inflight.get(key) === joined) inflight.delete(key)
          joined.abort.abort()
        }
      }
      const onAbort = () => {
        leave()
        reject(signal?.reason)
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      joined.promise.then(
        (result) => {
          signal?.removeEventListener('abort', onAbort)
          resolve(result)
        },
        (error) => {
          signal?.removeEventListener('abort', onAbort)
          reject(error)
        },
      )
    })
  }

  /**
   * Reads the class tile that covers `tile` (above z13, its z13 parent) and tells the coverage
   * listeners what it found. Concurrent calls for one tile share one read. Rejects below Zp, and
   * on any read failure (network, 5xx, abort): a rejection says nothing about coverage and is not
   * reported to the listeners. A coverage check must read a rejection as "cannot tell".
   */
  async function getClassTile(requested: TileId, signal?: AbortSignal): Promise<ClassTile> {
    assertInPyramid(requested.z)
    return shared(inflight, fetchTile, archiveTile(requested), signal)
  }

  /**
   * Whether the archives have the class tile that covers `requested`, read from the PMTiles
   * directories only: no tile bytes are downloaded. Same sharing and failure rules as
   * `getClassTile`, but it emits no coverage event (only the layer's own read does); a tile the
   * layer is already reading is joined, not looked up.
   */
  async function hasClassTile(requested: TileId, signal?: AbortSignal): Promise<SlopeCoverage> {
    assertInPyramid(requested.z)
    const tile = archiveTile(requested)
    const reading = inflight.get(`${tile.z}/${tile.x}/${tile.y}`)
    if (reading) return (await shared(inflight, fetchTile, tile, signal)).coverage
    return shared(lookups, lookupTile, tile, signal)
  }

  return {
    getClassTile,
    hasClassTile,
    /**
     * Bytes for the `ubac-slope://z/x/y` protocol. `no-data` gives an empty buffer, which
     * MapLibre draws as a loaded, fully transparent tile, so no parent tile shows through.
     */
    async load(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
      const requested = parseClassUrl(url)
      try {
        const tile = await getClassTile(requested, signal)
        return tile.coverage === 'data' ? tile.data : new ArrayBuffer(0)
      } catch (error) {
        // MapLibre does not retry an errored raster tile, so say the tile is blank.
        if (!signal?.aborted) emit({ tile: archiveTile(requested), coverage: 'error' })
        throw error
      }
    },
    /**
     * Called with the coverage of every tile read successfully (`tile` is the archive tile, z13
     * at most). A failed read of the layer is reported as `error`; one of `getClassTile` is not. Returns a function that
     * unsubscribes.
     */
    onCoverage(listener: (event: CoverageEvent) => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type ClassSource = ReturnType<typeof createClassSource>
