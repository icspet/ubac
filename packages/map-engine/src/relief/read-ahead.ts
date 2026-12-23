/**
 * What a zoom in would wait for before its first byte of relief: the header and the directory of
 * the elevation archive for the finer levels. They are read while the map rests, about 10 KB each
 * and once, so that the tiles are asked for straight away. No tile is read ahead.
 */
import { findTile, type PMTiles, zxyToTileId } from 'pmtiles'
import type { TileId } from '../slope/core'
import { RELIEF_MAX_ZOOM } from '../slope/dem-source'

/** Zoom levels above the one in view. A pinch often goes through two. */
const LEVELS = 2
/** As deep as PMTiles itself follows directories. */
const MAX_DEPTH = 3

export type DirectoryArchive = Pick<PMTiles, 'cache' | 'source'>

/** The tiles under a point, on the levels finer than the view. */
export function aheadTiles(lng: number, lat: number, zoom: number): TileId[] {
  const mercator = Math.asinh(Math.tan((lat * Math.PI) / 180))
  const tiles: TileId[] = []
  const first = Math.floor(zoom) + 1
  for (let z = first; z < first + LEVELS && z <= RELIEF_MAX_ZOOM; z++) {
    const n = 2 ** z
    tiles.push({
      z,
      x: Math.floor(((lng + 180) / 360) * n),
      y: Math.floor(((1 - mercator / Math.PI) / 2) * n),
    })
  }
  return tiles
}

export async function readDirectories({ cache, source }: DirectoryArchive, { z, x, y }: TileId) {
  const header = await cache.getHeader(source)
  const id = zxyToTileId(z, x, y)
  let offset = header.rootDirectoryOffset
  let length = header.rootDirectoryLength
  for (let depth = 0; depth <= MAX_DEPTH; depth++) {
    const entry = findTile(await cache.getDirectory(source, offset, length, header), id)
    // No entry, or one with a run of tiles: there is no further directory to read.
    if (!entry || entry.runLength > 0) return
    offset = header.leafDirectoryOffset + entry.offset
    length = entry.length
  }
}

export interface ReadAheadDeps {
  /** The browser asks pages to use less data. */
  saveData: boolean
  /** The archive with a tile, or undefined when it is known not to exist. */
  open: (tile: TileId) => DirectoryArchive | undefined
  failed: (tile: TileId, archive: DirectoryArchive, error: unknown) => void
}

export function readReliefAhead(
  { lng, lat, zoom }: { lng: number; lat: number; zoom: number },
  { saveData, open, failed }: ReadAheadDeps,
): void {
  if (saveData) return
  for (const tile of aheadTiles(lng, lat, zoom)) {
    const archive = open(tile)
    if (archive) readDirectories(archive, tile).catch((error) => failed(tile, archive, error))
  }
}
