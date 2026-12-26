import { describe, expect, it, vi } from 'vitest'
import { tileCentreLatitude } from './core'
import { overscaleTerrarium, overscaleWindow } from './overscale'
import { closeUpSlope, paintSlope } from './paint'
import {
  type PaintPort,
  type PaintReply,
  type PaintRequest,
  paintClient,
  servePaint,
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
