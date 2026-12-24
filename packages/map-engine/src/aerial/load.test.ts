import { describe, expect, it, vi } from 'vitest'
import { createAerialLoader, type PlacedImage } from './load'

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
