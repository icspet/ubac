import { describe, expect, it, vi } from 'vitest'
import { createAerialLoader } from './load'

const bytes = () => new Response(new Uint8Array([1, 2, 3]))
const signal = () => new AbortController().signal
const ANETO = 'ubac-aerial://pnoa/14/8221/6043'
const FAR = 'ubac-aerial://pnoa/14/8505/5850'
/** Holds Andorra, so it is on the border of all three. */
const BORDER = 'ubac-aerial://icgc/9/258/188'

function loader(answer: () => Response = bytes) {
  const fetchPhoto = vi.fn(async (_url: string, _signal: AbortSignal) => answer())
  const cut = vi.fn(async () => ({}) as ImageBitmap)
  return { fetchPhoto, cut, load: createAerialLoader({ fetchPhoto, cut }) }
}

describe('a photo tile', () => {
  it('passes through as it came when one country has all of it', async () => {
    const { load, fetchPhoto, cut } = loader()
    const data = await load(ANETO, signal())
    expect(new Uint8Array(data as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]))
    expect(fetchPhoto).toHaveBeenCalledOnce()
    expect(cut).not.toHaveBeenCalled()
  })

  it('asks for nothing outside the country, and is empty', async () => {
    const { load, fetchPhoto } = loader()
    expect((await load(FAR, signal())) as ArrayBuffer).toHaveProperty('byteLength', 0)
    expect(fetchPhoto).not.toHaveBeenCalled()
  })

  it('is cut on the border', async () => {
    const { load, cut } = loader()
    await load(BORDER, signal())
    expect(cut).toHaveBeenCalledOnce()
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
