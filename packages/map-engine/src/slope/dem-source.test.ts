import { describe, expect, it, vi } from 'vitest'
import type { DecodedImage } from './core'
import {
  createDemSource,
  type DemArchive,
  overscaleTerrarium,
  overscaleWindow,
  regionalArchiveUrl,
  regionOf,
} from './dem-source'
import { decodeTerrarium } from './terrarium'

const SIZE = 512
const PLANET = 'https://example.test/planet.pmtiles'

function terrarium(metres: number): [number, number, number] {
  const v = Math.round((metres + 32768) * 256)
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256]
}

/** Parent tile: elevation = 1000 + x (a ramp of 1 m per pixel along x). */
function rampImage(): DecodedImage {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) data.set([...terrarium(1000 + x), 255], (y * SIZE + x) * 4)
  }
  return { data, width: SIZE, height: SIZE }
}

const bytes = (n: number) => new Uint8Array([n]).buffer

/** Archive that has the listed `z/x/y` tiles, or throws `error` on every read. */
function fakeArchive(tiles: Record<string, number>, error?: Error): DemArchive & { calls: number } {
  const archive = {
    calls: 0,
    getZxy: async (z: number, x: number, y: number) => {
      archive.calls++
      if (error) throw error
      const id = tiles[`${z}/${x}/${y}`]
      return id === undefined ? undefined : { data: bytes(id) }
    },
  }
  return archive
}

function setup(archives: Record<string, DemArchive>) {
  const openArchive = vi.fn((url: string) => {
    const a = archives[url]
    if (!a) throw new Error(`unexpected archive ${url}`)
    return a
  })
  const encodePng = vi.fn(async () => bytes(99))
  const decodeImage = vi.fn(async () => rampImage())
  const source = createDemSource({ planetUrl: PLANET, openArchive, decodeImage, encodePng })
  return { source, openArchive, encodePng, decodeImage }
}

describe('archive routing', () => {
  it.each([
    ['Pyrenees (Aneto)', { z: 13, x: 4110, y: 3021 }, { x: 32, y: 23 }],
    ['Alps (Mont Blanc)', { z: 13, x: 4252, y: 2919 }, { x: 33, y: 22 }],
    ['Tromso (z14)', { z: 14, x: 9054, y: 3712 }, { x: 35, y: 14 }],
    ['Western antimeridian edge', { z: 13, x: 0, y: 4096 }, { x: 0, y: 32 }],
    ['Eastern antimeridian edge', { z: 13, x: 8191, y: 4096 }, { x: 63, y: 32 }],
  ])('%s maps to its z6 archive', (_name, tile, region) => {
    expect(regionOf(tile)).toEqual(region)
  })

  it('names the archive like Mapterhorn', () => {
    expect(regionalArchiveUrl(32, 23)).toBe('https://download.mapterhorn.com/6-32-23.pmtiles')
  })

  it('reads planet up to z12 and the regional archive from z13', async () => {
    const regional = fakeArchive({ '13/4110/3021': 7 })
    const planet = fakeArchive({ '12/4116/2988': 3 })
    const { source } = setup({
      [PLANET]: planet,
      [regionalArchiveUrl(32, 23)]: regional,
    })
    expect(await source.getDemTile({ z: 12, x: 4116, y: 2988 })).toEqual({
      data: bytes(3),
      dataZoom: 12,
      source: 'planet',
    })
    expect(await source.getDemTile({ z: 13, x: 4110, y: 3021 })).toEqual({
      data: bytes(7),
      dataZoom: 13,
      source: 'regional',
    })
    expect(regional.calls).toBe(1)
    expect(planet.calls).toBe(1)
  })

  it('keeps the getTile contract: bytes or undefined', async () => {
    const { source } = setup({ [PLANET]: fakeArchive({ '5/1/1': 4 }) })
    expect(await source.getTile({ z: 5, x: 1, y: 1 })).toEqual(bytes(4))
    expect(await source.getTile({ z: 5, x: 2, y: 2 })).toBeUndefined()
  })
})

describe('overscale quadrant maths', () => {
  it.each([
    [{ z: 13, x: 10, y: 20 }, { z: 12, x: 5, y: 10 }, 0, 0],
    [{ z: 13, x: 11, y: 20 }, { z: 12, x: 5, y: 10 }, 256, 0],
    [{ z: 13, x: 10, y: 21 }, { z: 12, x: 5, y: 10 }, 0, 256],
    [{ z: 13, x: 11, y: 21 }, { z: 12, x: 5, y: 10 }, 256, 256],
  ])('z13 %j takes %j at (%i, %i)', (tile, parent, x0, y0) => {
    expect(overscaleWindow(tile)).toEqual({ parent, scale: 2, x0, y0, size: 256 })
  })

  it('takes a 128 px window two zooms down', () => {
    expect(overscaleWindow({ z: 14, x: 7, y: 6 })).toEqual({
      parent: { z: 12, x: 1, y: 1 },
      scale: 4,
      x0: 384,
      y0: 256,
      size: 128,
    })
  })

  it('upsamples the right half of a ramp to the tile size', () => {
    const out = overscaleTerrarium(rampImage(), { scale: 2, x0: 256, y0: 0 })
    const elevationAt = (px: number) =>
      decodeTerrarium(out[px * 4]!, out[px * 4 + 1]!, out[px * 4 + 2]!)
    // Output pixel i sits at parent x = 256 + (i + 0.5) / 2 - 0.5, so the ramp gives 1000 + that.
    expect(elevationAt(0)).toBeCloseTo(1000 + 255.75, 1)
    expect(elevationAt(1)).toBeCloseTo(1000 + 256.25, 1)
    expect(elevationAt(511)).toBeCloseTo(1000 + 511, 1)
    expect(out[3]).toBe(255)
  })
})

describe('fallback to the planet tile', () => {
  const missing = new Error('Bad response code: 404')

  it('overscales the z12 parent when the archive is a 404', async () => {
    const planet = fakeArchive({ '12/5/10': 3 })
    const { source, decodeImage, encodePng } = setup({
      [PLANET]: planet,
      [regionalArchiveUrl(0, 0)]: fakeArchive({}, missing),
    })
    const tile = await source.getDemTile({ z: 13, x: 11, y: 21 })
    expect(tile).toEqual({ data: bytes(99), dataZoom: 12, source: 'planet-overscaled' })
    expect(decodeImage).toHaveBeenCalledWith(bytes(3))
    const [rgba, width, height] = encodePng.mock.calls[0] as unknown as [
      Uint8ClampedArray,
      number,
      number,
    ]
    expect([rgba.length, width, height]).toEqual([SIZE * SIZE * 4, SIZE, SIZE])
  })

  it('overscales when the archive exists but has no such tile', async () => {
    const { source } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: fakeArchive({}),
    })
    expect((await source.getDemTile({ z: 13, x: 10, y: 20 }))?.source).toBe('planet-overscaled')
  })

  it('does not ask a 404 archive again', async () => {
    const regional = fakeArchive({}, missing)
    const { source, openArchive } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: regional,
    })
    await source.getDemTile({ z: 13, x: 10, y: 20 })
    await source.getDemTile({ z: 13, x: 11, y: 20 })
    expect(regional.calls).toBe(1)
    expect(openArchive).toHaveBeenCalledTimes(2)
  })

  it('opens a failed archive afresh after a network error', async () => {
    const regional = fakeArchive({}, new TypeError('Failed to fetch'))
    const { source, openArchive } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: regional,
    })
    await source.getDemTile({ z: 13, x: 10, y: 20 })
    await source.getDemTile({ z: 13, x: 11, y: 20 })
    expect(regional.calls).toBe(2)
    expect(openArchive.mock.calls.filter(([u]) => u !== PLANET)).toHaveLength(2)
  })

  it('returns undefined when the planet has no parent either', async () => {
    const { source } = setup({
      [PLANET]: fakeArchive({}),
      [regionalArchiveUrl(0, 0)]: fakeArchive({}),
    })
    expect(await source.getDemTile({ z: 13, x: 10, y: 20 })).toBeUndefined()
  })
})

describe('instances and abort', () => {
  it('opens one archive per URL and reuses it', async () => {
    const { source, openArchive } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3, '11/2/5': 3 }),
      [regionalArchiveUrl(0, 0)]: fakeArchive({ '13/10/20': 1, '13/11/20': 1 }),
    })
    await source.getDemTile({ z: 12, x: 5, y: 10 })
    await source.getDemTile({ z: 11, x: 2, y: 5 })
    await source.getDemTile({ z: 13, x: 10, y: 20 })
    await source.getDemTile({ z: 13, x: 11, y: 20 })
    expect(openArchive.mock.calls.map(([u]) => u)).toEqual([PLANET, regionalArchiveUrl(0, 0)])
  })

  it('passes the signal on and rejects when aborted, without falling back', async () => {
    const controller = new AbortController()
    const planet = fakeArchive({ '12/5/10': 3 })
    const regional: DemArchive = {
      getZxy: async (_z, _x, _y, signal) => {
        controller.abort()
        signal?.throwIfAborted()
        return undefined
      },
    }
    const { source, decodeImage } = setup({
      [PLANET]: planet,
      [regionalArchiveUrl(0, 0)]: regional,
    })
    await expect(source.getDemTile({ z: 13, x: 10, y: 20 }, controller.signal)).rejects.toThrow()
    expect(planet.calls).toBe(0)
    expect(decodeImage).not.toHaveBeenCalled()
  })
})
