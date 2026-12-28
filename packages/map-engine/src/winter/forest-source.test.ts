import { describe, expect, it, vi } from 'vitest'
import type { ClassArchive } from '../slope/class-source'
import { createForestSource } from './forest-source'

const signal = new AbortController().signal
const notFound = () => Promise.reject(new Error('Bad response code: 404'))

/** Archives by URL: the tiles each holds as `z/x/y`, or how its header read fails. */
function source(held: Record<string, string[] | Error>) {
  const reads = vi.fn()
  const openArchive = (url: string): ClassArchive => {
    const tiles = held[url]
    const has = async (z: number, x: number, y: number) =>
      Array.isArray(tiles) && tiles.includes(`${z}/${x}/${y}`)
    return {
      getHeader: async () =>
        tiles === undefined ? notFound() : tiles instanceof Error ? Promise.reject(tiles) : {},
      hasZxy: has,
      getZxy: async (z, x, y) => {
        reads(url, `${z}/${x}/${y}`)
        return (await has(z, x, y)) ? { data: new Uint8Array([url.length]).buffer } : undefined
      },
    }
  }
  return { forest: createForestSource({ openArchive }), reads }
}
const PYRENEES = '/forest-data/forest-pyrenees.pmtiles'
const ALPS = '/forest-data/forest-alps.pmtiles'
const aneto = { z: 14, x: 8220, y: 6042 }
const blanc = { z: 12, x: 2126, y: 1458 }

describe('the forest archives', () => {
  it('gives the z12 tile over a finer one, from whichever region has it', async () => {
    const { forest, reads } = source({ [PYRENEES]: ['12/2055/1510'], [ALPS]: ['12/2126/1458'] })
    expect(await forest.read(aneto, signal)).toEqual(new Uint8Array([PYRENEES.length]).buffer)
    expect(await forest.read(blanc, signal)).toEqual(new Uint8Array([ALPS.length]).buffer)
    expect(reads).toHaveBeenCalledWith(PYRENEES, '12/2055/1510')
    expect(await forest.has(aneto, signal)).toBe(true)
  })

  it('reads a tile once for the finer ones under it, and gives each its own bytes', async () => {
    const { forest, reads } = source({ [PYRENEES]: ['12/2055/1510'] })
    const [one, other] = await Promise.all([
      forest.read(aneto, signal),
      forest.read({ ...aneto, x: 8221 }, signal),
    ])
    expect(one).not.toBe(other)
    expect(reads.mock.calls.filter(([url]) => url === PYRENEES)).toHaveLength(1)
  })

  it('has nothing where no archive holds the tile, or there is no archive', async () => {
    const { forest } = source({ [PYRENEES]: ['12/2055/1510'] })
    expect(await forest.read(blanc, signal)).toBeNull()
    expect(await forest.has(blanc, signal)).toBe(false)
    expect(await source({}).forest.read(aneto, signal)).toBeNull()
  })

  it('draws the region that has the tile when the other one cannot be read', async () => {
    const { forest } = source({
      [PYRENEES]: ['12/2055/1510'],
      [ALPS]: new Error('Bad response code: 503'),
    })
    expect(await forest.read(aneto, signal)).toEqual(new Uint8Array([PYRENEES.length]).buffer)
    expect(await forest.has(aneto, signal)).toBe(true)
    // Not in the Pyrenees: the unread one may hold it.
    await expect(forest.read(blanc, signal)).rejects.toThrow('503')
    await expect(forest.has(blanc, signal)).rejects.toThrow('503')
  })

  it('fails, and does not say there is nothing, when an archive cannot be read', async () => {
    const { forest } = source({ [PYRENEES]: new Error('Bad response code: 503') })
    await expect(forest.read(aneto, signal)).rejects.toThrow('503')
    await expect(forest.has(aneto, signal)).rejects.toThrow('503')
  })
})
