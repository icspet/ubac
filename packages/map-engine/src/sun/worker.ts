/** The sun worker: the terrain once, then each place of the sun in and the shade out. */
import type { DecodedImage } from '../slope/core'
import { type OverscaleWindow, overscaleTerrarium } from '../slope/overscale'
import { decodeTerrariumTile } from '../slope/terrarium'
import { type Cancel, type JobPort, type JobReply, serveJobs } from '../worker-jobs'
import {
  type Block,
  cellOf,
  listed,
  NEAR_MAX_ZOOM,
  type Picture,
  type Pictures,
  tilesOf,
} from './ground'
import { holeOf, paintShade } from './paint'
import { type PlacedGrid, type Sun, shadeNested } from './shade'

export const TILE = 512
/** Tiles kept decoded, a megabyte each: a small move reads most of them again. */
const KEPT_TILES = 36

export interface GroundTile {
  data: ArrayBuffer
  /** Set when `data` is a coarser tile: the part that stands in for this one. */
  window?: OverscaleWindow | undefined
}

export interface GroundBlock {
  block: Block
  /** In the order of `tilesOf`. Undefined where the height is not known. */
  tiles: (GroundTile | undefined)[]
}

export interface SunJob {
  /** Left out while it is the same as in the last job. */
  ground?: Pictures<GroundBlock> | undefined
  sun: Sun
}

export interface Shade {
  /** `SUN`, `SHADE` or `UNKNOWN` for each cell, by rows from the north. */
  cells: Uint8Array
  image: ImageBitmap
}

export type SunAnswer = Pictures<Shade>

export type SunRequest = (SunJob & { id: number }) | Cancel
export type SunReply = JobReply<SunAnswer>

export interface SunWorkerDeps {
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  toImage: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ImageBitmap>
}

export function serveSun(port: JobPort<SunReply, SunRequest>, deps: SunWorkerDeps): void {
  const kept = new Map<string, Float32Array>()
  let ground: { name: Picture; block: Block; grid: PlacedGrid }[] | undefined

  const heightsOf = async (key: string, { data, window }: GroundTile) => {
    const held = kept.get(key)
    if (held) {
      kept.delete(key)
      kept.set(key, held)
      return held
    }
    const image = await deps.decodeImage(data)
    if (image.width !== TILE || image.height !== TILE) {
      throw new Error(`The elevation tile ${key} is ${image.width} x ${image.height}`)
    }
    const heights = decodeTerrariumTile(window ? overscaleTerrarium(image, window) : image.data)
    kept.set(key, heights)
    for (const oldest of kept.keys()) {
      if (kept.size <= KEPT_TILES) break
      kept.delete(oldest)
    }
    return heights
  }

  const gridOf = async ({ block, tiles }: GroundBlock): Promise<PlacedGrid> => {
    const width = block.cols * TILE
    const height = block.rows * TILE
    const heights = new Float32Array(width * height).fill(Number.NaN)
    await Promise.all(
      tilesOf(block).map(async ({ z, x, y }, i) => {
        const tile = tiles[i]
        if (!tile) return
        // A coarser tile in its place is not the tile itself, which may come later.
        const from = tile.window ? `<${tile.window.parent.z}` : ''
        const read = await heightsOf(`${z}/${x}/${y}${from}`, tile)
        const left = (i % block.cols) * TILE
        const top = Math.floor(i / block.cols) * TILE
        for (let row = 0; row < TILE; row++) {
          heights.set(read.subarray(row * TILE, (row + 1) * TILE), (top + row) * width + left)
        }
      }),
    )
    // Placed in cells of the finest zoom there is, which are whole numbers for every block.
    const scale = 2 ** (NEAR_MAX_ZOOM - block.z)
    const [x, y] = [block.x * TILE * scale, block.y * TILE * scale]
    return { heights, width, height, cellM: cellOf(block), x, y, scale }
  }

  serveJobs<SunJob, SunAnswer>(
    port,
    async (job) => {
      if (job.ground) {
        const next = []
        for (const [name, given] of listed(job.ground)) {
          next.push({ name, block: given.block, grid: await gridOf(given) })
        }
        ground = next
      }
      if (!ground) throw new Error('No terrain was given')
      const shades = shadeNested(
        ground.map(({ grid }) => grid),
        job.sun,
      )
      const made = await Promise.all(
        ground.map(async ({ name, block, grid }, i) => {
          const cells = shades[i] as Uint8Array
          const finer = ground?.[i - 1]?.block
          const hole = finer && holeOf(finer, block, TILE)
          const image = await deps.toImage(
            paintShade(cells, grid.width, hole),
            grid.width,
            grid.height,
          )
          return [name, { cells, image }] as const
        }),
      )
      return Object.fromEntries(made) as unknown as SunAnswer
    },
    (answer) => listed(answer).flatMap(([, { cells, image }]) => [cells.buffer, image]),
  )
}
