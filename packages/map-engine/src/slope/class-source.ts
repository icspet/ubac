import { PMTiles } from 'pmtiles'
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

export interface CoverageEvent {
  tile: TileId
  coverage: SlopeCoverage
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
  const open = options.openArchive ?? ((url: string) => new PMTiles(url))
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

  async function read(tile: TileId, signal?: AbortSignal): Promise<ArrayBuffer | undefined> {
    signal?.throwIfAborted()
    const url = classArchiveUrl(baseUrl, tile)
    if (absent.has(url)) return undefined
    const instance = archive(url)
    try {
      try {
        await instance.getHeader()
      } catch (error) {
        if (!isNotFound(error)) throw error
        absent.add(url)
        drop(url, instance)
        return undefined
      }
      return (await instance.getZxy(tile.z, tile.x, tile.y, signal))?.data
    } catch (error) {
      signal?.throwIfAborted()
      drop(url, instance)
      throw error
    }
  }

  /**
   * Reads the class tile that covers `tile` (above z13, its z13 parent) and tells the coverage
   * listeners what it found. Rejects below Zp, and on any read failure (network, 5xx, abort):
   * a rejection says nothing about coverage and is not reported to the listeners. T031 must
   * read a rejection as "cannot tell" and show the "No slope data here yet" message.
   */
  async function getClassTile(requested: TileId, signal?: AbortSignal): Promise<ClassTile> {
    assertInPyramid(requested.z)
    const tile = archiveTile(requested)
    const data = await read(tile, signal)
    const result: ClassTile = data ? { coverage: 'data', data } : { coverage: 'no-data' }
    for (const listener of listeners) {
      // A broken listener must not cost the map its tile.
      try {
        listener({ tile, coverage: result.coverage })
      } catch (error) {
        console.error(error)
      }
    }
    return result
  }

  return {
    getClassTile,
    /**
     * Bytes for the `ubac-slope://z/x/y` protocol. `no-data` gives an empty buffer, which
     * MapLibre draws as a loaded, fully transparent tile, so no parent tile shows through.
     */
    async load(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
      const tile = await getClassTile(parseClassUrl(url), signal)
      return tile.coverage === 'data' ? tile.data : new ArrayBuffer(0)
    },
    /**
     * Called with the coverage of every tile read successfully (`tile` is the archive tile, z13
     * at most). Failed reads are not reported: see `getClassTile`. Returns a function that
     * unsubscribes.
     */
    onCoverage(listener: (event: CoverageEvent) => void): () => void {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export type ClassSource = ReturnType<typeof createClassSource>
