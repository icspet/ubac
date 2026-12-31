import { describe, expect, it, vi } from 'vitest'
import { encodeLines } from '../fixtures/encode-tile'
import { metresBetween } from '../track/line'
import type { JobPort } from '../worker-jobs'
import { type Archive, pathFinder } from './finder'
import { lngLatOf } from './plane'
import { MAX_STRAIGHT_M } from './route'
import { type PathsReply, type PathsRequest, servePaths } from './worker'

const X = 8251
const Y = 6050
const at = (x: number, y: number) => lngLatOf([X * 4096 + x, Y * 4096 + y])
const FROM = at(1000, 1000)
const TO = at(3000, 1000)

const roads = (...parts: [number, number][][]) =>
  encodeLines('roads', [{ tags: { kind: 'path' }, parts }])
const straight = roads([
  [1000, 1000],
  [3000, 1000],
])

/** An archive with one tile of paths, at (X, Y), and nothing around it. */
function archive(data: () => Promise<Uint8Array> = async () => straight) {
  return {
    getZxy: vi.fn(async (_z: number, x: number, y: number, _signal?: AbortSignal) =>
      x === X && y === Y ? { data: (await data()).slice().buffer as ArrayBuffer } : undefined,
    ),
  }
}

/** Joins the page's end to the worker's without a worker. Messages are copied, as they would be. */
function fakeWorker() {
  const page: JobPort<PathsRequest, PathsReply> = {
    onmessage: null,
    onerror: null,
    postMessage: (message) => {
      queueMicrotask(() => worker.onmessage?.({ data: structuredClone(message) }))
    },
    terminate: vi.fn(),
  }
  const worker: JobPort<PathsReply, PathsRequest> = {
    onmessage: null,
    onerror: null,
    postMessage: (message) => {
      queueMicrotask(() => page.onmessage?.({ data: structuredClone(message) }))
    },
  }
  servePaths(worker)
  return page
}

const finder = (open: () => Archive) => pathFinder({ openArchive: open, createWorker: fakeWorker })
const signal = () => new AbortController().signal

describe('pathFinder', () => {
  it('answers with the line, and reads each tile once', async () => {
    const tiles = archive()
    const paths = finder(() => tiles)
    expect(await paths.find(FROM, TO, signal())).toMatchObject({ ok: true })
    const reads = tiles.getZxy.mock.calls.length
    expect(await paths.find(TO, FROM, signal())).toMatchObject({ ok: true })
    expect(tiles.getZxy.mock.calls).toHaveLength(reads)
  })

  it('reads nothing for points too far apart', async () => {
    const tiles = archive()
    const far = lngLatOf([(X + 20) * 4096, Y * 4096])
    expect(MAX_STRAIGHT_M).toBeLessThan(20 * 1500)
    expect(await finder(() => tiles).find(FROM, far, signal())).toEqual({
      ok: false,
      reason: 'too-far',
    })
    expect(tiles.getZxy).not.toHaveBeenCalled()
  })

  /**
   * Two points on stubs that go north out of their tile, more than the first margin away, and join
   * beyond the border. `here` adds paths to the tile of the points.
   */
  function goingNorth(...here: [number, number][][]) {
    const tiles: Record<string, Uint8Array> = {
      [`${X}/${Y}`]: roads(
        [
          [1000, 1600],
          [1000, 0],
        ],
        [
          [3000, 1600],
          [3000, 0],
        ],
        ...here,
      ),
      [`${X}/${Y - 1}`]: roads([
        [1000, 4096],
        [1000, 3996],
        [3000, 3996],
        [3000, 4096],
      ]),
    }
    return {
      getZxy: vi.fn(async (_z: number, x: number, y: number) => {
        const data = tiles[`${x}/${y}`]
        return data && { data: data.slice().buffer as ArrayBuffer }
      }),
    }
  }
  /** Metres across one unit of the tile. */
  const unit = metresBetween(at(0, 1600), at(4096, 1600)) / 4096

  it('reads wider when the way leaves what was read', async () => {
    const tiles = goingNorth()
    const found = await finder(() => tiles).find(at(1000, 1600), at(3000, 1600), signal())
    expect(found).toMatchObject({ ok: true })
    expect(tiles.getZxy.mock.calls.some(([, , y]) => y === Y - 1)).toBe(true)
  })

  it('reads wider when a shorter way may leave what was read', async () => {
    // A way round to the south, inside the tile, longer than the one through the north.
    const tiles = goingNorth([
      [1000, 1600],
      [1000, 4000],
      [3000, 4000],
      [3000, 1600],
    ])
    const found = await finder(() => tiles).find(at(1000, 1600), at(3000, 1600), signal())
    expect(found.ok && found.pathM / unit).toBeCloseTo(2 * 1700 + 2000, -2)
  })

  it('reads wider when the nearest path may join the others beyond what was read', async () => {
    // Another path beside the two points, farther from them than the ones they are on.
    const tiles = goingNorth([
      [1010, 1700],
      [2990, 1700],
    ])
    const points = [at(1000, 1600), at(3000, 1600)] as const
    const found = await finder(() => tiles).find(...points, signal(), [200, 200])
    expect(found).toMatchObject({ ok: true, leads: [0, 0] })
    expect(found).not.toHaveProperty('nearer')
  })

  it('reads no wider for a detour that is only the way to the path and back', async () => {
    const tiles = archive()
    const off = [at(2000, 1060), at(2010, 1060)] as const
    expect(await finder(() => tiles).find(...off, signal())).toMatchObject({ reason: 'detour' })
    const reads = tiles.getZxy.mock.calls.length
    await finder(() => tiles).find(at(2000, 1000), at(2010, 1000), signal())
    expect(tiles.getZxy.mock.calls).toHaveLength(2 * reads)
  })

  it('rejects when a tile cannot be read, and reads the same archive again next time', async () => {
    let down = true
    const open = vi.fn(() =>
      archive(async () => {
        if (down) throw new Error('HTTP 503')
        return straight
      }),
    )
    const paths = finder(open)
    await expect(paths.find(FROM, TO, signal())).rejects.toThrow(
      /Cannot read the paths tile 14\/\d+\/\d+: HTTP 503/,
    )
    down = false
    expect(await paths.find(FROM, TO, signal())).toMatchObject({ ok: true })
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('rejects a tile that cannot be decoded: it is not "no path"', async () => {
    const paths = finder(() => archive(async () => new Uint8Array([26, 200])))
    await expect(paths.find(FROM, TO, signal())).rejects.toThrow('Cannot find a path')
  })

  it('looks as far as it is told', async () => {
    const paths = finder(() => archive())
    const off = [at(1000, 1400), at(3000, 1400)] as const
    expect(await paths.find(...off, signal())).toMatchObject({ reason: 'no-path' })
    expect(await paths.find(...off, signal(), [300, 300])).toMatchObject({ ok: true })
  })

  it('stops the reads of a cancelled search', async () => {
    const reads: AbortSignal[] = []
    const tiles = {
      getZxy: (_z: number, _x: number, _y: number, signal?: AbortSignal) => {
        reads.push(signal as AbortSignal)
        return new Promise<undefined>(() => {})
      },
    }
    const abort = new AbortController()
    const found = finder(() => tiles).find(FROM, TO, abort.signal)
    abort.abort()
    await expect(found).rejects.toThrow('aborted')
    expect(reads.length).toBeGreaterThan(0)
    expect(reads.every((s) => s.aborted)).toBe(true)
  })
})
