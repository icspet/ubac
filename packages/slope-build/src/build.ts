import { neighbourTile, type TileId } from '@ubac/map-engine/slope'
import { classTile, tileCellSize } from './class-tile'
import type { DemReader } from './dem-reader'
import type { PmtilesTile } from './pmtiles-writer'
import { writeClassPng } from './png'
import { type Children, reduceTile } from './reduce'
import {
  BASE_ZOOM,
  type Bbox,
  baseTilesOf,
  PYRAMID_ZOOM,
  REGION_ZOOM,
  ringOf,
  TILE_SIZE,
  tileIntersectsAny,
} from './regions'

export type { DemImage, DemReader } from './dem-reader'

export interface BuildInput {
  /** Boxes whose tiles are built: a z13 tile is built when it overlaps any of them. */
  boxes: readonly Bbox[]
  /** The z6 archive (region) to build. */
  archive: { x: number; y: number }
  reader: DemReader
  /** Side of the DEM and class tiles. 512; tests use a smaller one. */
  tileSize?: number
  baseZoom?: number
  pyramidZoom?: number
  log?: (line: string) => void
}

export interface BuildStats {
  tilesByZoom: Record<number, number>
  /** Pixel count of the base zoom per class index 0 to 4. */
  classCounts: number[]
  /** Side neighbours that do not exist, so the edge pixel was repeated. */
  edgeRepeats: number
  /** Base tiles that came from the overscaled planet fallback. */
  overscaledTiles: number
}

export interface BuildOutput {
  tiles: PmtilesTile[]
  stats: BuildStats
}

/**
 * The class tiles of one z6 region, from the base zoom up to the pyramid zoom.
 *
 * Depth first, one z8 block at a time (T024 and T025 review notes): a parent is reduced from its
 * four children as soon as they exist, its PNG is kept, and the children's class arrays are
 * dropped. So at most a handful of 256 KiB class arrays are alive per level, not a whole level.
 * The z13 DEM tiles of a block are read into the disk cache first, a few at a time.
 *
 * A DEM tile that cannot be read throws and ends the build. A tile the DEM does not have
 * produces no output tile (never a flat one); its place in a parent reads as class 0.
 */
export async function buildTiles(input: BuildInput): Promise<BuildOutput> {
  const size = input.tileSize ?? TILE_SIZE
  const base = input.baseZoom ?? BASE_ZOOM
  const top = input.pyramidZoom ?? PYRAMID_ZOOM
  const { boxes, reader } = input
  const tiles: PmtilesTile[] = []
  const stats: BuildStats = {
    tilesByZoom: {},
    classCounts: [0, 0, 0, 0, 0],
    edgeRepeats: 0,
    overscaledTiles: 0,
  }

  async function side(tile: TileId, dx: number, dy: number) {
    const next = neighbourTile(tile, dx, dy)
    const got = next && (await reader.get(next))
    if (!got) {
      stats.edgeRepeats++
      return undefined
    }
    checkSize(got.image.width, got.image.height, next)
    return got.image
  }

  function checkSize(width: number, height: number, tile: TileId) {
    if (width !== size || height !== size) {
      throw new Error(
        `DEM tile ${tile.z}/${tile.x}/${tile.y} is ${width}x${height}, expected ${size}x${size}`,
      )
    }
  }

  async function leaf(x: number, y: number): Promise<Uint8Array | undefined> {
    const tile = { z: base, x, y }
    const centre = await reader.get(tile)
    if (!centre) return undefined
    checkSize(centre.image.width, centre.image.height, tile)
    if (centre.source === 'planet-overscaled') stats.overscaledTiles++
    const sides = {
      north: await side(tile, 0, -1),
      south: await side(tile, 0, 1),
      west: await side(tile, -1, 0),
      east: await side(tile, 1, 0),
    }
    const indices = classTile(centre.image, sides, tileCellSize(tile))
    for (const v of indices) stats.classCounts[v] = (stats.classCounts[v] as number) + 1
    return indices
  }

  async function node(z: number, x: number, y: number): Promise<Uint8Array | undefined> {
    if (!tileIntersectsAny(z, x, y, boxes)) return undefined
    let indices: Uint8Array | undefined
    if (z === base) indices = await leaf(x, y)
    else {
      const north = [await node(z + 1, 2 * x, 2 * y), await node(z + 1, 2 * x + 1, 2 * y)] as const
      const south = [
        await node(z + 1, 2 * x, 2 * y + 1),
        await node(z + 1, 2 * x + 1, 2 * y + 1),
      ] as const
      indices = reduceTile([north[0], north[1], south[0], south[1]] satisfies Children, size)
    }
    if (!indices) return undefined
    tiles.push({ z, x, y, data: writeClassPng(indices, size, size) })
    stats.tilesByZoom[z] = (stats.tilesByZoom[z] ?? 0) + 1
    return indices
  }

  const blocks = 2 ** (top - REGION_ZOOM)
  for (let by = 0; by < blocks; by++) {
    for (let bx = 0; bx < blocks; bx++) {
      const block = { z: top, x: input.archive.x * blocks + bx, y: input.archive.y * blocks + by }
      const wanted = baseTilesOf(block, boxes)
      if (wanted.length === 0) continue
      await reader.prefetch(ringOf(wanted))
      await node(block.z, block.x, block.y)
      input.log?.(`  block ${block.z}/${block.x}/${block.y}: ${wanted.length} tiles at z${base}`)
    }
  }
  return { tiles, stats }
}
