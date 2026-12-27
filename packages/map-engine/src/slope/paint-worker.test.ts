import { describe, expect, it, vi } from 'vitest'
import { groundCover } from '../winter/cover'
import { paintWinter } from '../winter/paint'
import { workerJobs } from '../worker-jobs'
import { type DecodedImage, tileCentreLatitude } from './core'
import { overscaleTerrarium, overscaleWindow } from './overscale'
import { closeUpSlope, paintSlope } from './paint'
import {
  type PaintPort,
  type PaintReply,
  type PaintRequest,
  paintClient,
  servePaint,
  type WinterJob,
} from './paint-worker'
import { imageGrid } from './point'
import { metersPerPixel } from './slope'

const signal = new AbortController().signal
const base = { z: 13, x: 4110, y: 3021 }
const tile = { z: 15, x: 16441, y: 12085 }
/** Ground of 512 x 512 pixels that rises to the east, more and more. */
const image = () => {
  const data = new Uint8ClampedArray(512 * 512 * 4).fill(255)
  for (let i = 0; i < 512 * 512; i++) {
    const v = Math.round((1000 + ((i % 512) / 6) ** 2 + 32768) * 256)
    data.set([(v >> 16) & 255, (v >> 8) & 255, v & 255], i * 4)
  }
  return { data, width: 512, height: 512 }
}

function painter() {
  const post = <T>(to: () => ((event: { data: T }) => void) | null) =>
    vi.fn((data: T) => queueMicrotask(() => to()?.({ data })))
  const page: PaintPort<PaintRequest, PaintReply> = {
    onmessage: null,
    onerror: null,
    postMessage: post(() => worker.onmessage),
  }
  const worker: PaintPort<PaintReply, PaintRequest> = {
    onmessage: null,
    onerror: null,
    postMessage: post(() => page.onmessage),
  }
  const decodeImage = vi.fn(async () => image())
  servePaint(worker, { decodeImage, encodePng: async (rgba) => rgba.slice().buffer })
  return { paint: paintClient(() => page), decodeImage }
}
const cell = metersPerPixel(tileCentreLatitude(13, base.y), 13)

describe('painting the slope in a worker', () => {
  it('gives the picture of the tile, and decodes its elevation once', async () => {
    const { paint, decodeImage } = painter()
    const job = () => ({
      tile,
      base,
      centre: { source: 'regional' as const, dataZoom: 13, data: new ArrayBuffer(4) },
      around: {},
    })
    const [first, again] = await Promise.all([paint(job(), signal), paint(job(), signal)])
    const wanted = paintSlope(closeUpSlope(tile, imageGrid(image()), {}, cell))
    expect(new Uint8ClampedArray(first)).toEqual(wanted)
    expect(again).toEqual(first)
    expect(decodeImage).toHaveBeenCalledOnce()
  })

  it('paints the planet tile that stands in as the build does', async () => {
    const window = overscaleWindow(base)
    const { paint } = painter()
    const centre = {
      source: 'planet-overscaled' as const,
      dataZoom: 12,
      parent: new ArrayBuffer(4),
      window,
    }
    const built = { data: overscaleTerrarium(image(), window), width: 512, height: 512 }
    const wanted = paintSlope(closeUpSlope(tile, imageGrid(built), {}, cell))
    const got = await paint({ tile, base, centre, around: {} }, signal)
    expect(new Uint8ClampedArray(got)).toEqual(wanted)
  })
})

describe('drawing the winter map in the same worker', () => {
  it('paints a tile from its relief, its sides and, far out, its steepest classes', async () => {
    const decode = async (bytes: ArrayBuffer) => {
      if (new Uint8Array(bytes)[0] === FOREST) return forestImage()
      if (new Uint8Array(bytes)[0] !== CLASSES) return image()
      // The 45 class in the west half, as its index in the red.
      const data = new Uint8ClampedArray(512 * 512 * 4)
      for (let i = 0; i < 512 * 512; i++) data[i * 4] = i % 512 < 256 ? 4 : 0
      return { data, width: 512, height: 512 }
    }
    const { draw } = winter(decode)
    const job = {
      winter: { z: 12, x: 2055, y: 1510 },
      centre: new ArrayBuffer(4),
      sides: { east: new ArrayBuffer(4) },
      classes: classTile(),
      forest: new Uint8Array([FOREST]).buffer,
    }
    const got = await draw(job, signal)
    const wanted = paintWinter(
      job.winter,
      imageGrid(image()),
      { east: imageGrid(image()) },
      { steep: (x) => x < 256, cover: groundCover(forestImage(), job.winter, 512) },
    )
    expect(Buffer.from(got).equals(Buffer.from(wanted.buffer))).toBe(true)
  })
})

const FOREST = 7
/** A forest tile with trees in its north half. */
const forestImage = () => {
  const data = new Uint8ClampedArray(514 * 514 * 4)
  for (let i = 0; i < 514 * 514; i++) data[i * 4] = i < 514 * 257 ? 2 : 1
  return { data, width: 514, height: 514 }
}

describe('a winter tile over z13', () => {
  it('shows the rock of the z13 slope, as the slope view paints it', async () => {
    const { draw } = winter(async (bytes) =>
      new Uint8Array(bytes)[0] === FOREST ? forestImage() : image(),
    )
    const at = { z: 15, x: 16441, y: 12085 }
    const job = {
      winter: at,
      centre: new ArrayBuffer(4),
      sides: {},
      forest: new Uint8Array([FOREST]).buffer,
      base: { tile: { z: 13, x: 4110, y: 3021 }, centre: new ArrayBuffer(4), around: {} },
    }
    const got = await draw(job, signal)
    const slopes = closeUpSlope(at, imageGrid(image()), {}, cell)
    const wanted = paintWinter(
      at,
      imageGrid(image()),
      {},
      {
        slopes,
        cover: groundCover(forestImage(), at, 512),
      },
    )
    expect(Buffer.from(got).equals(Buffer.from(wanted.buffer))).toBe(true)
  })
})

describe('many winter tiles at once', () => {
  it('are drawn one at a time, so that few are decoded together', async () => {
    let going = 0
    let most = 0
    const { draw } = winter(async (bytes) => {
      most = Math.max(most, ++going)
      await new Promise((resolve) => setTimeout(resolve, 1))
      going--
      return new Uint8Array(bytes)[0] === FOREST ? forestImage() : image()
    })
    const sides = () => ({ west: new ArrayBuffer(4), east: new ArrayBuffer(4) })
    const jobs = Array.from({ length: 4 }, (_, i) =>
      draw(
        {
          // Far apart, so that each has its own forest tile.
          winter: { z: 14, x: 8000 + 4 * i, y: 6000 },
          centre: new ArrayBuffer(4),
          sides: sides(),
          forest: new Uint8Array([FOREST]).buffer,
        },
        signal,
      ),
    )
    await Promise.all(jobs)
    // The four of one tile: its own, its two sides and its forest.
    expect(most).toBe(4)
  })

  it('go on after one that failed', async () => {
    let calls = 0
    const { draw } = winter(async (bytes) => {
      if (calls++ === 0) throw new Error('broken picture')
      return new Uint8Array(bytes)[0] === FOREST ? forestImage() : image()
    })
    const job = (x: number) => ({
      winter: { z: 14, x, y: 6000 },
      centre: new ArrayBuffer(4),
      sides: {},
      forest: new Uint8Array([FOREST]).buffer,
    })
    const [first, second] = await Promise.allSettled([draw(job(1), signal), draw(job(2), signal)])
    expect(first?.status).toBe('rejected')
    expect(second?.status).toBe('fulfilled')
  })
})

/** What marks the class tile apart from an elevation image in the fake decoder. */
const CLASSES = 0x89

function winter(decode: (bytes: ArrayBuffer) => Promise<DecodedImage>) {
  const page: PaintPort<PaintRequest, PaintReply> = {
    onmessage: null,
    onerror: null,
    postMessage: (data) => queueMicrotask(() => worker.onmessage?.({ data })),
  }
  const worker: PaintPort<PaintReply, PaintRequest> = {
    onmessage: null,
    onerror: null,
    postMessage: (data) => queueMicrotask(() => page.onmessage?.({ data })),
  }
  servePaint(worker, { decodeImage: decode, encodePng: async (rgba) => rgba.slice().buffer })
  const draw = workerJobs<WinterJob>(() => page, { cannot: 'Cannot', failed: 'Failed' })
  return { draw }
}

/** The smallest class tile that can be given its colours: one pixel of the build's layout. */
function classTile(): ArrayBuffer {
  const chunk = (type: string, data: number[]) => [
    0,
    0,
    0,
    data.length,
    ...[...type].map((c) => c.charCodeAt(0)),
    ...data,
    0,
    0,
    0,
    0,
  ]
  return new Uint8Array([
    CLASSES,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    ...chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 4, 3, 0, 0, 0]),
    ...chunk('PLTE', new Array(15).fill(0)),
    ...chunk('tRNS', [0]),
    ...chunk('IDAT', [0]),
    ...chunk('IEND', []),
  ]).buffer
}
