/** The forest tiles of the winter map (spec 019), from one PMTiles archive per region. */
import { shareTiles } from '../shared-tiles'
import { type ClassArchive, createClassSource } from '../slope/class-source'
import type { TileId } from '../slope/core'
import { forestTile } from './cover'

/** Where the dev and preview servers serve `UBAC_FOREST_DIR` (vite-plugin-slope-data). */
const DEFAULT_FOREST_BASE_URL = '/forest-data/'
/** The archives, as `scripts/forest_tiles.py` names them after its regions. */
const REGIONS = ['pyrenees', 'alps']
/** Tiles kept as read, about 10 KB each: many finer tiles are painted from one. */
const KEPT_BYTES = 2 * 1024 * 1024

export interface ForestOptions {
  baseUrl?: string | undefined
  openArchive?: (url: string) => ClassArchive
}

/**
 * What the region that has the tile answers, or nothing where none has it. A region that cannot
 * be read fails the tile only when no other has it: it may be the one that holds it.
 */
async function ofAnyRegion<T>(
  reads: Promise<T>[],
  has: (answer: T) => boolean,
): Promise<T | undefined> {
  const settled = await Promise.allSettled(reads)
  for (const read of settled) if (read.status === 'fulfilled' && has(read.value)) return read.value
  for (const read of settled) if (read.status === 'rejected') throw read.reason
  return undefined
}

export function createForestSource({ baseUrl, openArchive }: ForestOptions = {}) {
  // A region's archive is read as a slope archive is: a 404 is no data and is not asked again, and
  // any other failure rejects and opens the archive afresh next time.
  const regions = REGIONS.map((region) =>
    createClassSource({
      archiveUrl: () => `${baseUrl || DEFAULT_FOREST_BASE_URL}forest-${region}.pmtiles`,
      ...(openArchive && { openArchive }),
    }),
  )

  const tiles = shareTiles(async (key, signal) => {
    const [z, x, y] = key.split('/').map(Number) as [number, number, number]
    const found = await ofAnyRegion(
      regions.map((r) => r.getClassTile({ z, x, y }, signal)),
      (read) => read.coverage === 'data',
    )
    return { data: found?.coverage === 'data' ? new Uint8Array(found.data) : null }
  }, KEPT_BYTES)

  return {
    /** The bytes of the forest tile that covers `tile`, the caller's own, or null where none. */
    async read(tile: TileId, signal: AbortSignal): Promise<ArrayBuffer | null> {
      const { z, x, y } = forestTile(tile)
      const { data } = await tiles(`${z}/${x}/${y}`, signal)
      return data && (data.buffer as ArrayBuffer)
    },
    /** Whether an archive has it, without reading it. */
    async has(tile: TileId, signal?: AbortSignal): Promise<boolean> {
      const covering = forestTile(tile)
      const found = await ofAnyRegion(
        regions.map((r) => r.hasClassTile(covering, signal)),
        (coverage) => coverage === 'data',
      )
      return found === 'data'
    },
  }
}

export type ForestSource = ReturnType<typeof createForestSource>
