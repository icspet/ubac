import { describe, expect, it, vi } from 'vitest'
import { terrarium } from '../slope/plane-fixture'
import type { JobPort } from '../worker-jobs'
import { workerJobs } from '../worker-jobs'
import type { Block } from './ground'
import { SHADE, SUN, UNKNOWN } from './shade'
import {
  type GroundTile,
  type SunAnswer,
  type SunJob,
  type SunReply,
  type SunRequest,
  serveSun,
  TILE,
} from './worker'

const NEAR: Block = { z: 12, x: 2055, y: 1510, cols: 1, rows: 1 }
const FAR: Block = { z: 9, x: 255, y: 187, cols: 3, rows: 3 }
/** In the south, over a wall of 1,500 m across the tile. */
const NOON = { altitude: 24, azimuth: 180 }
const WALL = [200, 230] as const

const flat = () => 1000
const wall = (row: number) => (row >= WALL[0] && row < WALL[1] ? 2500 : 1000)

/** The bytes only say which picture they stand for. */
function setup() {
  const pictures: ((row: number) => number)[] = [flat, wall]
  const decodeImage = vi.fn(async (bytes: ArrayBuffer) => {
    const height = pictures[new Uint8Array(bytes)[0] as number] as (row: number) => number
    const data = new Uint8ClampedArray(TILE * TILE * 4)
    for (let row = 0; row < TILE; row++) {
      const [r, g, b] = terrarium(height(row))
      for (let i = row * TILE; i < (row + 1) * TILE; i++) data.set([r, g, b, 255], i * 4)
    }
    return { data, width: TILE, height: TILE }
  })
  const page = {} as JobPort<SunRequest, SunReply>
  const worker = {} as JobPort<SunReply, SunRequest>
  page.postMessage = (data) => queueMicrotask(() => worker.onmessage?.({ data }))
  worker.postMessage = (data) => queueMicrotask(() => page.onmessage?.({ data }))
  serveSun(worker, {
    decodeImage,
    toImage: async (_, width, height) => ({ width, height }) as ImageBitmap,
  })
  const run = workerJobs<SunJob, SunAnswer>(() => page, { cannot: 'Cannot', failed: 'Failed' })
  return { decodeImage, run: (job: SunJob) => run(job, new AbortController().signal) }
}

const tile = (picture: 0 | 1): GroundTile => ({ data: new Uint8Array([picture]).buffer })
const ground = (near: GroundTile | undefined): SunJob['ground'] => ({
  near: { block: NEAR, tiles: [near] },
  far: { block: FAR, tiles: Array.from({ length: 9 }, () => tile(0)) },
})
const at = (cells: Uint8Array, row: number) => cells[row * TILE + 256]

describe('the sun worker', () => {
  it('shades the ground behind a wall, and keeps the terrain for the next hour', async () => {
    const { run, decodeImage } = setup()
    const first = await run({ ground: ground(tile(1)), sun: NOON })
    expect(at(first.near.cells, 150)).toBe(SHADE)
    expect(at(first.near.cells, 300)).toBe(SUN)
    expect(first.near.image).toEqual({ width: TILE, height: TILE })
    expect(first.far.image).toEqual({ width: 3 * TILE, height: 3 * TILE })

    const read = decodeImage.mock.calls.length
    const evening = await run({ sun: { altitude: 24, azimuth: 0 } })
    expect(at(evening.near.cells, 150)).toBe(SUN)
    expect(at(evening.near.cells, 300)).toBe(SHADE)
    expect(decodeImage).toHaveBeenCalledTimes(read)
  })

  it('gives a middle picture when it is given its ground', async () => {
    const mid = { z: 10, x: 513, y: 377, cols: 1, rows: 1 }
    const given = ground(tile(0))
    if (!given) throw new Error('no ground')
    const answer = await setup().run({
      ground: { ...given, mid: { block: mid, tiles: [tile(1)] } },
      sun: NOON,
    })
    expect(at(answer.mid?.cells as Uint8Array, 150)).toBe(SHADE)
    expect(at(answer.mid?.cells as Uint8Array, 300)).toBe(SUN)
    expect(answer.mid?.image).toEqual({ width: TILE, height: TILE })
  })

  it('says unknown, not sun, where a tile is missing', async () => {
    const { near } = await setup().run({ ground: ground(undefined), sun: NOON })
    expect(new Set(near.cells)).toEqual(new Set([UNKNOWN]))
  })

  it('reads the part of a coarser tile that stands in for one', async () => {
    const { run } = setup()
    // The top half of the parent: its wall comes out twice as far down and twice as thick.
    const window = { parent: { z: 11, x: 1027, y: 755 }, scale: 2, x0: 0, y0: 0, size: 256 }
    const { near } = await run({ ground: ground({ ...tile(1), window }), sun: NOON })
    expect(at(near.cells, 380)).toBe(SHADE)
    expect(at(near.cells, 480)).toBe(SUN)
  })

  it('fails when it was given no terrain', async () => {
    await expect(setup().run({ sun: NOON })).rejects.toThrow('No terrain was given')
  })
})
