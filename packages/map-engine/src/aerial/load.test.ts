import { describe, expect, it, vi } from 'vitest'
import { coverageOf } from './area'
import type { PlacedImage } from './image'
import { createAerialLoader } from './load'
import { aerialService } from './services'

const bytes = () => new Response(new Uint8Array([1, 2, 3]))
const signal = () => new AbortController().signal
const ANETO = 'ubac-aerial://pnoa/14/8221/6043'
const FAR = 'ubac-aerial://pnoa/14/8505/5850'
/** Holds Andorra, so it is on the border of all three. */
const BORDER = 'ubac-aerial://icgc/9/258/188'

function loader(answer: () => Response = bytes) {
  const fetchPhoto = vi.fn(async (_url: string, _signal: AbortSignal) => answer())
  const draw = vi.fn(
    async (_images: PlacedImage[], _rings: number[][], _signal: AbortSignal) => ({}) as ImageBitmap,
  )
  return { fetchPhoto, draw, load: createAerialLoader({ fetchPhoto, draw }) }
}

describe('a photo tile', () => {
  it('passes through as it came when one country has all of it', async () => {
    const { load, fetchPhoto, draw } = loader()
    const data = await load(ANETO, signal())
    expect(new Uint8Array(data as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]))
    expect(fetchPhoto).toHaveBeenCalledOnce()
    expect(draw).not.toHaveBeenCalled()
  })

  it('asks for nothing outside the country, and is empty', async () => {
    const { load, fetchPhoto } = loader()
    expect((await load(FAR, signal())) as ArrayBuffer).toHaveProperty('byteLength', 0)
    expect(fetchPhoto).not.toHaveBeenCalled()
  })

  it('is cut on the border', async () => {
    const { load, draw } = loader()
    await load(BORDER, signal())
    expect(draw).toHaveBeenCalledOnce()
    expect(draw.mock.calls[0]?.[1]).not.toEqual([])
  })

  it('is made from the photo where the service gives a satellite image', async () => {
    const { load, fetchPhoto, draw } = loader()
    // The tile over ANETO.
    await load('ubac-aerial://pnoa/13/4110/3021', signal())
    const asked = fetchPhoto.mock.calls.map(([url]) => /tilematrix=.*$/.exec(url)?.[0])
    expect(asked).toEqual([
      'tilematrix=14&tilerow=6042&tilecol=8220',
      'tilematrix=14&tilerow=6042&tilecol=8221',
      'tilematrix=14&tilerow=6043&tilecol=8220',
      'tilematrix=14&tilerow=6043&tilecol=8221',
    ])
    const [images, rings] = draw.mock.calls[0] ?? []
    expect(images?.map(({ x, y, size }) => [x, y, size])).toEqual([
      [0, 0, 128],
      [128, 0, 128],
      [0, 128, 128],
      [128, 128, 128],
    ])
    expect(rings).toEqual([])
  })

  it('asks only for the parts of that photo its country has', async () => {
    const { load, fetchPhoto, draw } = loader()
    const { area } = aerialService('pnoa')
    // Spanish tiles of level 13 along the border by Vignemale and Aneto.
    const tiles = []
    for (let x = 4080; x < 4130; x++) {
      for (let y = 3005; y < 3025; y++) {
        const kept = [0, 1, 2, 3].filter(
          (i) => coverageOf(area, { z: 14, x: 2 * x + (i % 2), y: 2 * y + (i >> 1) }) !== 'outside',
        )
        if (kept.length > 0 && kept.length < 4) tiles.push({ x, y, kept })
      }
    }
    const { x, y, kept } = tiles[0] as (typeof tiles)[number]
    await load(`ubac-aerial://pnoa/13/${x}/${y}`, signal())
    expect(fetchPhoto).toHaveBeenCalledTimes(kept.length)
    const [images, rings] = draw.mock.calls[0] ?? []
    expect(images?.map((image) => [image.x, image.y])).toEqual(
      kept.map((i) => [(i % 2) * 128, (i >> 1) * 128]),
    )
    expect(rings).not.toEqual([])
  })

  it('comes as it is from level 13 in France, whose photo starts there', async () => {
    const { load, fetchPhoto, draw } = loader()
    // North of Vignemale.
    await load('ubac-aerial://ign/13/4096/3012', signal())
    expect(fetchPhoto).toHaveBeenCalledOnce()
    expect(draw).not.toHaveBeenCalled()
  })

  it('stops the other parts when one fails, and reports that failure over a 404', async () => {
    const signals: AbortSignal[] = []
    const fetchPhoto = vi.fn(async (_url: string, signal: AbortSignal) => {
      signals.push(signal)
      return new Response('no', { status: signals.length === 1 ? 404 : 503 })
    })
    const load = createAerialLoader({ fetchPhoto, draw: vi.fn() })
    await expect(load('ubac-aerial://pnoa/13/4110/3021', signal())).rejects.toMatchObject({
      status: 503,
    })
    expect(signals.every((s) => s.aborted)).toBe(true)
  })

  // MapLibre enlarges the parent tile for an error that says 404, and reports no error.
  it('says 404 where the service has no tile inside its area', async () => {
    const { load } = loader(() => new Response('no', { status: 404 }))
    await expect(load(ANETO, signal())).rejects.toMatchObject({ status: 404 })
    await expect(load(BORDER, signal())).rejects.toMatchObject({ status: 404 })
  })

  it('fails with the address and the status on a server error', async () => {
    const { load } = loader(() => new Response('down', { status: 503 }))
    await expect(load(ANETO, signal())).rejects.toThrow(/ign\.es.*HTTP 503/)
  })
})
