/**
 * What a zoom in would wait for before its first byte of relief: the header and the directory of
 * the elevation archive for the finer levels. They are read while the map rests, about 10 KB each
 * and once, so that the tiles are asked for straight away. No tile is read ahead.
 */
import { findTile, type PMTiles, zxyToTileId } from 'pmtiles'
import { tilePosition } from '../coverage'
import type { TileId } from '../slope/core'
import { RELIEF_MAX_ZOOM } from '../slope/dem-source'
import { isNotFound } from '../slope/not-found'

/** Zoom levels above the one in view. A pinch often goes through two. */
const LEVELS = 2
/** As deep as PMTiles itself follows directories. */
const MAX_DEPTH = 3

export type DirectoryArchive = Pick<PMTiles, 'cache' | 'source'>

/** The tiles under a point, on the levels finer than the view. */
export function aheadTiles(lng: number, lat: number, zoom: number): TileId[] {
  const tiles: TileId[] = []
  const first = Math.floor(zoom) + 1
  for (let z = first; z < first + LEVELS && z <= RELIEF_MAX_ZOOM; z++) {
    const { x, y } = tilePosition(lng, lat, z)
    tiles.push({ z, x, y })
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
  saveData: () => boolean
  /** The archive with a tile, or undefined when it is known not to exist. */
  open: (tile: TileId) => DirectoryArchive | undefined
  /** The archive with a tile answered 404 to its header: there is none. */
  missing: (tile: TileId) => void
  failed: (tile: TileId, archive: DirectoryArchive, error: unknown) => void
}

/**
 * Reads ahead for a view. The same tiles as the last time read nothing: the map comes to rest
 * often without moving, and a read that failed must not be repeated each time.
 */
export function createReliefReadAhead({ saveData, open, missing, failed }: ReadAheadDeps) {
  let last = ''
  return ({ lng, lat, zoom }: { lng: number; lat: number; zoom: number }): void => {
    if (saveData()) return
    const tiles = aheadTiles(lng, lat, zoom)
    const key = tiles.map(({ z, x, y }) => `${z}/${x}/${y}`).join(' ')
    if (key === last) return
    last = key
    for (const tile of tiles) {
      const archive = open(tile)
      if (!archive) continue
      // The header alone first: only its 404 says that there is no archive. It is read once.
      archive.cache.getHeader(archive.source).then(
        () => readDirectories(archive, tile).catch((error) => failed(tile, archive, error)),
        (error) => {
          if (isNotFound(error)) missing(tile)
          else failed(tile, archive, error)
        },
      )
    }
  }
}
