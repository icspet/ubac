import { PMTiles } from 'pmtiles'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DecodedImage } from './core'
import {
  createDemSource,
  type DemArchive,
  overscaledElevation,
  overscaleTerrarium,
  overscaleWindow,
  regionalArchiveUrl,
  regionOf,
} from './dem-source'
import { decodeTerrarium, decodeTerrariumTile } from './terrarium'

const SIZE = 512
const PLANET = 'https://example.test/planet.pmtiles'

function terrarium(metres: number): [number, number, number] {
  const v = Math.round((metres + 32768) * 256)
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256]
}

/** Parent tile: elevation = 1000 + x + 2y (1 m per pixel along x, 2 m along y). */
function rampImage(): DecodedImage {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++)
      data.set([...terrarium(1000 + x + 2 * y), 255], (y * SIZE + x) * 4)
  }
  return { data, width: SIZE, height: SIZE }
}

const bytes = (n: number) => new Uint8Array([n]).buffer

/**
 * Archive that has the listed `z/x/y` tiles. `headerError` fails the header read, `readError`
 * fails every tile read.
 */
function fakeArchive(
  tiles: Record<string, number>,
  failures: { headerError?: Error; readError?: Error } = {},
): DemArchive & { calls: number; headerCalls: number } {
  const archive = {
    calls: 0,
    headerCalls: 0,
    getHeader: async () => {
      archive.headerCalls++
      if (failures.headerError) throw failures.headerError
      return {}
    },
    getZxy: async (z: number, x: number, y: number) => {
      archive.calls++
      if (failures.readError) throw failures.readError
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
  const source = createDemSource({
    planetUrl: PLANET,
    openArchive,
    decodeImage,
    encodePng,
  })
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
    expect(overscaleWindow(tile)).toEqual({
      parent,
      scale: 2,
      x0,
      y0,
      size: 256,
    })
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

  /** Elevation of output pixel (i, j) of an overscaled window of the ramp, edges clamped. */
  const expected = (win: { scale: number; x0: number; y0: number }, i: number, j: number) => {
    const clamp = (v: number) => Math.min(SIZE - 1, Math.max(0, v))
    const sx = clamp(win.x0 + (i + 0.5) / win.scale - 0.5)
    const sy = clamp(win.y0 + (j + 0.5) / win.scale - 0.5)
    return 1000 + sx + 2 * sy
  }
  const elevationAt = (rgba: Uint8ClampedArray, i: number, j: number) => {
    const o = (j * SIZE + i) * 4
    return decodeTerrarium(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!)
  }
  const probes: [number, number][] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
    [255, 255],
    [256, 257],
    [511, 0],
    [0, 511],
    [511, 511],
    [301, 77],
  ]

  it.each([
    ['upper right', { scale: 2, x0: 256, y0: 0 }],
    ['lower left', { scale: 2, x0: 0, y0: 256 }],
    ['lower right', { scale: 2, x0: 256, y0: 256 }],
    ['upper left', { scale: 2, x0: 0, y0: 0 }],
    ['z14 window', { scale: 4, x0: 384, y0: 256 }],
  ])('upsamples the %s window of a ramp in x and y', (_name, win) => {
    const out = overscaleTerrarium(rampImage(), win)
    for (const [i, j] of probes) {
      expect(elevationAt(out, i, j), `pixel ${i},${j}`).toBeCloseTo(expected(win, i, j), 2)
    }
    expect(out[3]).toBe(255)
  })

  it('blends vertically between pixel centres', () => {
    const out = overscaleTerrarium(rampImage(), { scale: 2, x0: 0, y0: 256 })
    // Row 1 sits at parent y 256.25: 2 m per pixel makes it 0.5 m above row 256.
    expect(elevationAt(out, 100, 1) - elevationAt(out, 100, 0)).toBeCloseTo(1, 2)
  })

  it('reads the parent pixels outside the window at its left edge', () => {
    const out = overscaleTerrarium(rampImage(), { scale: 2, x0: 0, y0: 0 })
    // Pixel 511 sits at parent x 255.25, between parent pixels 255 and 256.
    expect(elevationAt(out, 511, 0)).toBeCloseTo(1000 + 255.25 + 2 * 0, 2)
  })

  it('clamps at the parent edge instead of reading the previous row', () => {
    const out = overscaleTerrarium(rampImage(), { scale: 2, x0: 0, y0: 256 })
    // Pixel 0 sits at parent x -0.25: it repeats parent pixel 0.
    expect(elevationAt(out, 0, 0)).toBeCloseTo(1000 + 0 + 2 * 255.75, 2)
  })
})

describe('fallback to the planet tile', () => {
  const missing = new Error('Bad response code: 404')

  it('overscales the z12 parent when the archive is a 404', async () => {
    const planet = fakeArchive({ '12/5/10': 3 })
    const { source, decodeImage, encodePng } = setup({
      [PLANET]: planet,
      [regionalArchiveUrl(0, 0)]: fakeArchive({}, { headerError: missing }),
    })
    const tile = await source.getDemTile({ z: 13, x: 11, y: 21 })
    expect(tile).toEqual({
      data: bytes(99),
      dataZoom: 12,
      source: 'planet-overscaled',
    })
    expect(decodeImage).toHaveBeenCalledWith(bytes(3))
    const [rgba, width, height] = encodePng.mock.calls[0] as unknown as [
      Uint8ClampedArray,
      number,
      number,
    ]
    expect([rgba.length, width, height]).toEqual([SIZE * SIZE * 4, SIZE, SIZE])
    // 13/11/21 is the lower right quadrant of 12/5/10.
    const win = { scale: 2, x0: 256, y0: 256 }
    const at = (i: number, j: number) => {
      const o = (j * SIZE + i) * 4
      return decodeTerrarium(rgba[o]!, rgba[o + 1]!, rgba[o + 2]!)
    }
    expect(at(0, 0)).toBeCloseTo(1000 + 255.75 + 2 * 255.75, 2)
    expect(at(511, 511)).toBeCloseTo(1000 + 511 + 2 * 511, 2)
    expect(at(300, 40)).toBeCloseTo(1000 + (256 + 300.5 / 2 - 0.5) + 2 * (256 + 40.5 / 2 - 0.5), 2)
  })

  it('overscales when the archive exists but has no such tile', async () => {
    const { source } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: fakeArchive({}),
    })
    expect((await source.getDemTile({ z: 13, x: 10, y: 20 }))?.source).toBe('planet-overscaled')
  })

  it('does not ask a 404 archive again', async () => {
    const regional = fakeArchive({}, { headerError: missing })
    const { source, openArchive } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: regional,
    })
    await source.getDemTile({ z: 13, x: 10, y: 20 })
    await source.getDemTile({ z: 13, x: 11, y: 20 })
    expect(regional.headerCalls).toBe(1)
    expect(openArchive).toHaveBeenCalledTimes(2)
  })

  it('rejects on a network error and opens the archive afresh next time', async () => {
    const regional = fakeArchive({}, { headerError: new TypeError('Failed to fetch') })
    const { source, openArchive, decodeImage } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: regional,
    })
    await expect(source.getDemTile({ z: 13, x: 10, y: 20 })).rejects.toThrow('Failed to fetch')
    await expect(source.getDemTile({ z: 13, x: 11, y: 20 })).rejects.toThrow('Failed to fetch')
    expect(regional.headerCalls).toBe(2)
    expect(openArchive.mock.calls.filter(([u]) => u !== PLANET)).toHaveLength(2)
    expect(decodeImage).not.toHaveBeenCalled()
  })

  it('rejects on a 5xx', async () => {
    const { source } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: fakeArchive(
        {},
        { headerError: new Error('Bad response code: 503') },
      ),
    })
    await expect(source.getDemTile({ z: 13, x: 10, y: 20 })).rejects.toThrow('503')
  })

  it('rejects on a 404 of tile data and does not mark the archive absent', async () => {
    const regional = fakeArchive({}, { readError: missing })
    const { source } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: regional,
    })
    await expect(source.getDemTile({ z: 13, x: 10, y: 20 })).rejects.toThrow('404')
    await expect(source.getDemTile({ z: 13, x: 11, y: 20 })).rejects.toThrow('404')
    expect(regional.calls).toBe(2)
  })

  it('reopens the planet archive after a failed read', async () => {
    const planet = fakeArchive({}, { readError: new TypeError('Failed to fetch') })
    const { source, openArchive } = setup({ [PLANET]: planet })
    await expect(source.getDemTile({ z: 5, x: 1, y: 1 })).rejects.toThrow()
    await expect(source.getDemTile({ z: 5, x: 1, y: 1 })).rejects.toThrow()
    expect(openArchive).toHaveBeenCalledTimes(2)
  })

  it('keeps a newer instance when an older one fails late', async () => {
    let fail!: (e: Error) => void
    const slow: DemArchive = {
      getHeader: async () => ({}),
      getZxy: () => new Promise((_, reject) => (fail = reject)),
    }
    const fresh = fakeArchive({ '5/1/1': 4 })
    const instances = [slow, fresh]
    const openArchive = vi.fn(() => instances.shift()!)
    const source = createDemSource({
      planetUrl: PLANET,
      openArchive,
      decodeImage: vi.fn(),
      encodePng: vi.fn(),
    })
    const first = source.getDemTile({ z: 5, x: 1, y: 1 })
    // Another request has dropped nothing yet: force a replacement by failing, then reading.
    fail(new TypeError('Failed to fetch'))
    await expect(first).rejects.toThrow()
    expect((await source.getDemTile({ z: 5, x: 1, y: 1 }))?.data).toEqual(bytes(4))
    expect((await source.getDemTile({ z: 5, x: 1, y: 1 }))?.data).toEqual(bytes(4))
    expect(openArchive).toHaveBeenCalledTimes(2)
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
      getHeader: async () => ({}),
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

describe('through the real PMTiles error', () => {
  const fetchStub = (status: number) =>
    vi.fn(async () => new Response(null, { status, headers: { 'Content-Length': '0' } }))

  afterEach(() => vi.unstubAllGlobals())

  function realRegional(status: number) {
    vi.stubGlobal('fetch', fetchStub(status))
    const planet = fakeArchive({ '12/5/10': 3 })
    const openArchive = vi.fn((url: string) => (url === PLANET ? planet : new PMTiles(url)))
    return createDemSource({
      planetUrl: PLANET,
      openArchive,
      decodeImage: async () => rampImage(),
      encodePng: async () => bytes(99),
    })
  }

  it('falls back when the real library reports a 404 archive', async () => {
    const source = realRegional(404)
    expect((await source.getDemTile({ z: 13, x: 10, y: 20 }))?.source).toBe('planet-overscaled')
  })

  it('rejects when the real library reports a 503', async () => {
    const source = realRegional(503)
    await expect(source.getDemTile({ z: 13, x: 10, y: 20 })).rejects.toThrow('503')
  })
})

describe('abort during decode', () => {
  it('rejects and does not encode', async () => {
    const controller = new AbortController()
    const { source, encodePng, decodeImage } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: fakeArchive({}),
    })
    decodeImage.mockImplementation(async () => {
      controller.abort()
      return rampImage()
    })
    await expect(source.getDemTile({ z: 13, x: 10, y: 20 }, controller.signal)).rejects.toThrow()
    expect(encodePng).not.toHaveBeenCalled()
  })
})

describe('DEM data without re-encoding (for the point readout)', () => {
  const missing = new Error('Bad response code: 404')

  it('gives the tile bytes where the archive has the tile', async () => {
    const { source, decodeImage } = setup({
      [PLANET]: fakeArchive({}),
      [regionalArchiveUrl(32, 23)]: fakeArchive({ '13/4110/3021': 7 }),
    })
    expect(await source.getDemData({ z: 13, x: 4110, y: 3021 })).toEqual({
      source: 'regional',
      dataZoom: 13,
      data: bytes(7),
    })
    expect(decodeImage).not.toHaveBeenCalled()
  })

  it('gives the planet parent bytes and the window to overscale, and encodes nothing', async () => {
    const { source, decodeImage, encodePng } = setup({
      [PLANET]: fakeArchive({ '12/5/10': 3 }),
      [regionalArchiveUrl(0, 0)]: fakeArchive({}, { headerError: missing }),
    })
    expect(await source.getDemData({ z: 13, x: 11, y: 21 })).toEqual({
      source: 'planet-overscaled',
      dataZoom: 12,
      parent: bytes(3),
      window: overscaleWindow({ z: 13, x: 11, y: 21 }),
    })
    expect(decodeImage).not.toHaveBeenCalled()
    expect(encodePng).not.toHaveBeenCalled()
  })

  it('is undefined when the planet has no parent either', async () => {
    const { source } = setup({
      [PLANET]: fakeArchive({}),
      [regionalArchiveUrl(0, 0)]: fakeArchive({}),
    })
    expect(await source.getDemData({ z: 13, x: 11, y: 21 })).toBeUndefined()
  })
})

describe('overscaledElevation', () => {
  // Rough ground, so a sampling or rounding difference would show.
  const rough = (() => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const metres = 2000 + 300 * Math.sin(x / 7) * Math.cos(y / 11) + 0.37 * x * y
        data.set([...terrarium(metres), 255], (y * SIZE + x) * 4)
      }
    }
    return { data, width: SIZE, height: SIZE }
  })()
  const elevation = decodeTerrariumTile(rough.data)
  const at = (x: number, y: number) =>
    elevation[Math.min(SIZE - 1, Math.max(0, y)) * SIZE + Math.min(SIZE - 1, Math.max(0, x))] ?? 0

  it.each([
    { z: 13, x: 10, y: 21 },
    { z: 13, x: 11, y: 20 },
    { z: 14, x: 7, y: 6 },
  ])('gives the elevation the overscaled tile %j decodes to, at every pixel', (tile) => {
    const win = overscaleWindow(tile)
    const tileElevation = decodeTerrariumTile(overscaleTerrarium(rough, win))
    for (let j = 0; j < SIZE; j++) {
      for (let i = 0; i < SIZE; i++) {
        const got = Math.fround(overscaledElevation(at, win, i, j))
        if (got !== tileElevation[j * SIZE + i]) {
          expect(got, `pixel ${i}, ${j}`).toBe(tileElevation[j * SIZE + i])
        }
      }
    }
  })
})

describe('finest tile for the relief (spec 005, FR-001 and FR-002)', () => {
  const missing = new Error('Bad response code: 404')
  const down = new Error('Bad response code: 503')
  /** A z15 tile and the ancestors it can stand on. */
  const tile = { z: 15, x: 16443, y: 12085 }
  const at = (z: number) => `${z}/${tile.x >> (15 - z)}/${tile.y >> (15 - z)}`
  const regionUrl = regionalArchiveUrl(32, 23)
  const get = (regional: DemArchive, planet: DemArchive = fakeArchive({ [at(12)]: 12 })) =>
    setup({ [PLANET]: planet, [regionUrl]: regional }).source.getReliefData(tile)

  it('gives the bytes of the tile itself, with nothing to resample', async () => {
    expect(await get(fakeArchive({ [at(15)]: 15, [at(14)]: 14 }))).toEqual({
      data: bytes(15),
      dataZoom: 15,
    })
  })

  it.each([
    [14, 2, { x0: 256, y0: 256, scale: 2 }],
    [13, 4, { x0: 384, y0: 128, scale: 4 }],
  ])('climbs to z%i when the finer levels are missing', async (z, _scale, window) => {
    const got = await get(fakeArchive({ [at(z)]: z }))
    expect(got).toMatchObject({ data: bytes(z), dataZoom: z, window })
    expect(got?.failure).toBeUndefined()
  })

  it('climbs to the planet z12 when the region has no tile', async () => {
    const got = await get(fakeArchive({}))
    expect(got).toMatchObject({ data: bytes(12), dataZoom: 12, window: { scale: 8 } })
    expect(got?.failure).toBeUndefined()
  })

  it('takes a missing archive as no fine data and asks for it once', async () => {
    const regional = fakeArchive({}, { headerError: missing })
    const { source } = setup({ [PLANET]: fakeArchive({ [at(12)]: 12 }), [regionUrl]: regional })
    for (let n = 0; n < 2; n++) {
      const got = await source.getReliefData(tile)
      expect(got).toMatchObject({ dataZoom: 12 })
      expect(got?.failure).toBeUndefined()
    }
    expect(regional.headerCalls).toBe(1)
  })

  it('keeps coarser relief after a 503, reports it and asks again', async () => {
    const regional = fakeArchive({}, { headerError: down })
    const { source } = setup({ [PLANET]: fakeArchive({ [at(12)]: 12 }), [regionUrl]: regional })
    const got = await source.getReliefData(tile)
    expect(got).toMatchObject({ data: bytes(12), dataZoom: 12, failure: down })
    const calls = regional.headerCalls
    expect(calls).toBe(1)
    await source.getReliefData(tile)
    expect(regional.headerCalls).toBeGreaterThan(calls)
  })

  it('uses the z14 parent when only the z15 read fails', async () => {
    const regional = fakeArchive({ [at(14)]: 14 })
    const read = regional.getZxy
    regional.getZxy = async (z, x, y) => {
      if (z === 15) throw down
      return read(z, x, y)
    }
    expect(await get(regional)).toMatchObject({ data: bytes(14), dataZoom: 14, failure: down })
  })

  it('rejects, not flat, when the finer read fails and the planet has nothing', async () => {
    await expect(get(fakeArchive({}, { readError: down }), fakeArchive({}))).rejects.toBe(down)
  })

  it('rejects when the planet read fails too', async () => {
    const planet = fakeArchive({}, { readError: down })
    await expect(get(fakeArchive({}), planet)).rejects.toThrow('503')
  })

  it('answers undefined only when nothing exists at all', async () => {
    expect(await get(fakeArchive({}), fakeArchive({}))).toBeUndefined()
  })

  it('stops at an abort without climbing', async () => {
    const planet = fakeArchive({ [at(12)]: 12 })
    const abort = new AbortController()
    const regional = fakeArchive({})
    regional.getZxy = async () => {
      abort.abort()
      throw new DOMException('aborted', 'AbortError')
    }
    const { source } = setup({ [PLANET]: planet, [regionUrl]: regional })
    await expect(source.getReliefData(tile, abort.signal)).rejects.toThrow(/abort/i)
    expect(planet.calls).toBe(0)
  })

  it('reads the planet as it is up to z12', async () => {
    const { source } = setup({ [PLANET]: fakeArchive({ '12/5/10': 3 }) })
    expect(await source.getReliefData({ z: 12, x: 5, y: 10 })).toEqual({
      data: bytes(3),
      dataZoom: 12,
    })
  })

  it('stands on the deepest level the planet archive has, as its header says', async () => {
    const planet = fakeArchive({ '10/513/377': 10 })
    planet.getHeader = async () => ({ maxZoom: 10 })
    const { source } = setup({ [PLANET]: planet, [regionUrl]: fakeArchive({}) })
    for (const t of [
      { z: 12, x: 2055, y: 1509 },
      { z: 15, x: 16443, y: 12075 },
    ]) {
      expect(await source.getReliefData(t)).toMatchObject({
        data: bytes(10),
        dataZoom: 10,
        window: overscaleWindow(t, 10),
      })
    }
  })

  it.each([14, 13, 12])('windows every corner of a z%i parent', (z) => {
    const scale = 2 ** (15 - z)
    for (const dx of [0, scale - 1]) {
      for (const dy of [0, scale - 1]) {
        const child = { z: 15, x: 100 * scale + dx, y: 50 * scale + dy }
        expect(overscaleWindow(child, z)).toEqual({
          parent: { z, x: 100, y: 50 },
          scale,
          x0: (dx * 512) / scale,
          y0: (dy * 512) / scale,
          size: 512 / scale,
        })
      }
    }
  })

  it('carries a ramp on past the parent edge, so two parents meet without a step', () => {
    const win = { scale: 8, x0: 0, y0: 448 }
    const out = overscaleTerrarium(rampImage(), win, 'extend')
    const elevation = decodeTerrariumTile(out)
    // Pixel (0, 511) sits at parent (-0.4375, 511.4375): outside the parent on both axes.
    expect(elevation[511 * SIZE]).toBeCloseTo(1000 - 0.4375 + 2 * 511.4375, 2)
  })
})
