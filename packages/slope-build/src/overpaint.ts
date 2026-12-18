import type { TileId } from '@ubac/map-engine/slope'
import { PMTiles } from 'pmtiles'
import { fileSource } from './fixture'
import { readClassPng } from './png'
import { reduceTile } from './reduce'

/**
 * How much larger the steep area looks on a pyramid level than at the base zoom (T026). Not part
 * of the build: the validation in `apps/web/validation/zmin-pyramid.validation.ts` runs it on the
 * built archives.
 */

/** Pixels per class index 0 to 4. */
export function countClasses(indices: Uint8Array): number[] {
  const counts = [0, 0, 0, 0, 0]
  for (const c of indices) counts[c] = (counts[c] as number) + 1
  return counts
}

/**
 * Area at each class or steeper (30, 35, 40, 45), in base-zoom pixels: one pixel of `zoom` covers
 * `4 ** (baseZoom - zoom)` base pixels.
 */
export function steepArea(counts: readonly number[], zoom: number, baseZoom: number): number[] {
  const scale = 4 ** (baseZoom - zoom)
  const out: number[] = []
  for (let c = 1; c <= 4; c++) {
    let sum = 0
    for (let k = c; k <= 4; k++) sum += counts[k] as number
    out.push(sum * scale)
  }
  return out
}

/** Painted area over base area, per class or steeper; null where the base has none of it. */
export function overpaint(
  counts: readonly number[],
  zoom: number,
  baseCounts: readonly number[],
  baseZoom: number,
): (number | null)[] {
  const base = steepArea(baseCounts, baseZoom, baseZoom)
  return steepArea(counts, zoom, baseZoom).map((a, i) => {
    const b = base[i] as number
    return b === 0 ? null : a / b
  })
}

export interface BlockLevel {
  zoom: number
  /** Pixels per class index over the block's footprint only. */
  counts: number[]
  /** Whether the level is in the archive; below the block it is reduced here. */
  stored: boolean
  /** Tiles of the level read from the archive. */
  tiles: number
  /** Bytes of those tiles; null for a reduced level. */
  bytes: number | null
}

type Quarter = Uint8Array | undefined

export type ReadTile = (z: number, x: number, y: number) => Promise<Uint8Array | undefined>

/**
 * Class counts of one block (a tile of the lowest stored level) at every level from `baseZoom`
 * down to `lowest`. Levels from `baseZoom` to the block's zoom are read from the archive; an
 * absent base tile counts as nothing, a missing block tile is an error. Levels under the block
 * are reduced from it with `reduceTile`, the block alone in its quadrant, and counted over its
 * footprint only: what those levels would paint over the same ground if they were built.
 */
export async function measureBlock(
  read: ReadTile,
  block: TileId,
  options: { baseZoom: number; lowest: number },
): Promise<BlockLevel[]> {
  const { baseZoom, lowest } = options
  const levels: BlockLevel[] = []
  let blockIndices: Uint8Array | undefined
  let size = 0
  for (let z = baseZoom; z >= block.z; z--) {
    const span = 2 ** (z - block.z)
    const counts = [0, 0, 0, 0, 0]
    let tiles = 0
    let bytes = 0
    for (let y = block.y * span; y < (block.y + 1) * span; y++) {
      for (let x = block.x * span; x < (block.x + 1) * span; x++) {
        const png = await read(z, x, y)
        if (png === undefined) {
          if (z === block.z) throw new Error(`Block tile ${z}/${x}/${y} is missing`)
          continue
        }
        const { indices, width } = readClassPng(png)
        size = width
        tiles++
        bytes += png.length
        const c = countClasses(indices)
        for (let k = 0; k < 5; k++) counts[k] = (counts[k] as number) + (c[k] as number)
        if (z === block.z) blockIndices = indices
      }
    }
    levels.push({ zoom: z, counts, stored: true, tiles, bytes })
  }

  let tile = blockIndices as Uint8Array
  let { x, y } = block
  for (let z = block.z - 1; z >= lowest; z--) {
    const children: [Quarter, Quarter, Quarter, Quarter] = [
      undefined,
      undefined,
      undefined,
      undefined,
    ]
    children[(x & 1) + 2 * (y & 1)] = tile
    tile = reduceTile(children, size) as Uint8Array
    x >>= 1
    y >>= 1
    // The block's footprint in this ancestor tile: `side` px wide, at its place among the
    // `2 ** k` blocks per row.
    const k = block.z - z
    const side = size / 2 ** k
    const ox = (block.x % 2 ** k) * side
    const oy = (block.y % 2 ** k) * side
    const counts = [0, 0, 0, 0, 0]
    for (let j = 0; j < side; j++) {
      for (let i = 0; i < side; i++) {
        const c = tile[(oy + j) * size + ox + i] as number
        counts[c] = (counts[c] as number) + 1
      }
    }
    levels.push({ zoom: z, counts, stored: false, tiles: 0, bytes: null })
  }
  return levels
}

/** Reads the tiles of a built archive on disk, as bytes. `close` releases the file. */
export function localArchive(path: string): { read: ReadTile; close: () => void } {
  const source = fileSource(path)
  const archive = new PMTiles(source)
  return {
    read: async (z, x, y) => {
      const got = await archive.getZxy(z, x, y)
      return got ? new Uint8Array(got.data) : undefined
    },
    close: () => source.close(),
  }
}
