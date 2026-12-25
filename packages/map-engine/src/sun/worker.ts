/** The sun worker: the terrain once, then each place of the sun in and the shade out. */
import type { DecodedImage } from '../slope/core'
import { type OverscaleWindow, overscaleTerrarium } from '../slope/overscale'
import { decodeTerrariumTile } from '../slope/terrarium'
import { type Cancel, type JobPort, type JobReply, serveJobs } from '../worker-jobs'
import { type Block, cellOf, tilesOf } from './ground'
import { holeOf, paintShade } from './paint'
import { type HeightGrid, type Sun, shadeWithin } from './shade'

export const TILE = 512
/** Tiles kept decoded, a megabyte each: a small move reads most of them again. */
const KEPT_TILES = 32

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
  ground?: { near: GroundBlock; far: GroundBlock } | undefined
  sun: Sun
}

export interface Shade {
  /** `SUN`, `SHADE` or `UNKNOWN` for each cell, by rows from the north. */
  cells: Uint8Array
  image: ImageBitmap
}

export interface SunAnswer {
  near: Shade
  far: Shade
}

export type SunRequest = (SunJob & { id: number }) | Cancel
export type SunReply = JobReply<SunAnswer>

export interface SunWorkerDeps {
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  toImage: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ImageBitmap>
}

export function serveSun(port: JobPort<SunReply, SunRequest>, deps: SunWorkerDeps): void {
  const kept = new Map<string, Float32Array>()
  let ground: { near: HeightGrid; far: HeightGrid; blocks: { near: Block; far: Block } } | undefined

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

  const gridOf = async ({ block, tiles }: GroundBlock): Promise<HeightGrid> => {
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
    return { heights, width, height, cellM: cellOf(block) }
  }

  serveJobs<SunJob, SunAnswer>(
    port,
    async (job) => {
      if (job.ground) {
        const { near, far } = job.ground
        const [nearGrid, farGrid] = [await gridOf(near), await gridOf(far)]
        ground = { near: nearGrid, far: farGrid, blocks: { near: near.block, far: far.block } }
      }
      if (!ground) throw new Error('No terrain was given')
      const { near, far, blocks } = ground
      const ratio = 2 ** (blocks.near.z - blocks.far.z)
      const shade = shadeWithin(
        near,
        {
          ...far,
          ratio,
          x: (blocks.near.x - blocks.far.x * ratio) * TILE,
          y: (blocks.near.y - blocks.far.y * ratio) * TILE,
        },
        job.sun,
      )
      const hole = holeOf(blocks.near, blocks.far, TILE)
      const [nearImage, farImage] = await Promise.all([
        deps.toImage(paintShade(shade.near, near.width), near.width, near.height),
        deps.toImage(paintShade(shade.far, far.width, hole), far.width, far.height),
      ])
      return {
        near: { cells: shade.near, image: nearImage },
        far: { cells: shade.far, image: farImage },
      }
    },
    ({ near, far }) => [near.cells.buffer, near.image, far.cells.buffer, far.image],
  )
}
