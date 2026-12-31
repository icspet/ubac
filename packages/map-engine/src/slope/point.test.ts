import { describe, expect, it, vi } from 'vitest'
import { slopeClass } from './classify'
import { type DecodedImage, tileCentreLatitude } from './core'
import { type DemData, overscaleTerrarium, overscaleWindow } from './dem-source'
import { terrarium } from './plane-fixture'
import {
  createPointReader,
  type ElevationGrid,
  formatSlope,
  imageGrid,
  lngLatToTilePixel,
  overscaledGrid,
  type PointAnswer,
  READOUT_ZOOM,
  readPixel,
  roundPoint,
} from './point'
import { metersPerPixel, slopeDegrees } from './slope'

const SIZE = 512
const ANETO = { lng: 0.6563, lat: 42.6314 }
const ANETO_TILE = { z: 13, x: 4110, y: 3021 }

/** A Terrarium tile whose elevation at pixel (x, y) is `metres(x, y)`. */
function image(metres: (x: number, y: number) => number, size = SIZE): DecodedImage {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) data.set([...terrarium(metres(x, y)), 255], (y * size + x) * 4)
  }
  return { data, width: size, height: size }
}

/** An elevation grid straight from numbers, for `readPixel`. */
function grid(values: Float32Array, size: number): ElevationGrid {
  return { size, at: (x, y) => values[y * size + x] ?? Number.NaN }
}

/** Centre of a pixel of a tile, in degrees. */
function pixelCentre(tile: { z: number; x: number; y: number }, px: number, py: number) {
  const n = 2 ** tile.z
  const lng = ((tile.x + (px + 0.5) / SIZE) / n) * 360 - 180
  const fy = (tile.y + (py + 0.5) / SIZE) / n
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI
  return { lng, lat }
}

/**
 * A DEM source over decoded tiles: `tiles` by `z/x/y` are regional tiles, `parents` by `z/x/y`
 * are planet tiles that stand in, overscaled, for any finer tile not in `tiles`.
 */
function fakeDem(tiles: Record<string, DecodedImage>, parents: Record<string, DecodedImage> = {}) {
  const images = new Map<ArrayBuffer, DecodedImage>()
  const bytesOf = (img: DecodedImage) => {
    const b = new ArrayBuffer(1)
    images.set(b, img)
    return b
  }
  const getDemData = vi.fn(
    async (
      t: { z: number; x: number; y: number },
      _signal?: AbortSignal,
    ): Promise<DemData | undefined> => {
      const own = tiles[`${t.z}/${t.x}/${t.y}`]
      if (own) return { source: 'regional', dataZoom: t.z, data: bytesOf(own) }
      const window = overscaleWindow(t)
      const p = parents[`${window.parent.z}/${window.parent.x}/${window.parent.y}`]
      if (!p) return undefined
      return { source: 'planet-overscaled', dataZoom: 12, parent: bytesOf(p), window }
    },
  )
  const decodeImage = vi.fn(async (b: ArrayBuffer) => {
    const img = images.get(b)
    if (!img) throw new Error('not an image')
    return img
  })
  return { dem: { getDemData }, decodeImage }
}

describe('lngLatToTilePixel', () => {
  it('puts the origin of the world at the corner of tile 0/0/0', () => {
    expect(lngLatToTilePixel(-180, 85, 0)).toMatchObject({ tile: { z: 0, x: 0, y: 0 }, px: 0 })
  })

  it('finds the tile of Aneto at the readout zoom', () => {
    const at = lngLatToTilePixel(ANETO.lng, ANETO.lat, READOUT_ZOOM)
    expect(at?.tile).toEqual(ANETO_TILE)
  })

  it('wraps longitudes past the antimeridian', () => {
    expect(lngLatToTilePixel(190, 0, 3)?.tile.x).toBe(lngLatToTilePixel(-170, 0, 3)?.tile.x)
  })

  it('has no tile beyond Web Mercator or for non-finite input', () => {
    expect(lngLatToTilePixel(0, 86, 5)).toBeUndefined()
    expect(lngLatToTilePixel(Number.NaN, 0, 5)).toBeUndefined()
  })
})

describe('READOUT_ZOOM', () => {
  it('is z13, the zoom of the class tiles, whatever the map zoom', () => {
    expect(READOUT_ZOOM).toBe(13)
  })
})

describe('readPixel', () => {
  it('reads the slope slopeDegrees gives the same pixel, inside and on the edge', () => {
    const w = 8
    const values = new Float32Array(w * w)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) values[y * w + x] = 30 * x + 5 * y * y
    const painted = slopeDegrees(values, w, w, 20)
    for (const [px, py] of [
      [3, 3],
      [0, 0],
      [7, 4],
      [2, 7],
    ] as const) {
      const r = readPixel(grid(values, w), {}, px, py, 20)
      expect(r.slope).toBe(painted[py * w + px])
      expect(r.elevation).toBe(values[py * w + px])
    }
  })

  it('throws when a side grid has a different size than the centre', () => {
    const centre = grid(new Float32Array(25), 5)
    const small = grid(new Float32Array(16), 4)
    expect(() => readPixel(centre, { west: small }, 0, 0, 10)).toThrow(/west.*4x4, expected 5x5/)
  })

  it('gives exactly 45 degrees where the ground rises one cell size per pixel', () => {
    const w = 5
    const values = new Float32Array(w * w)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) values[y * w + x] = 10 * x
    expect(readPixel(grid(values, w), {}, 2, 2, 10).slope).toBe(45)
  })

  it('gives 0 degrees on flat ground', () => {
    expect(readPixel(grid(new Float32Array(25).fill(1200), 5), {}, 2, 2, 10)).toEqual({
      elevation: 1200,
      slope: 0,
      aspect: Number.NaN,
    })
  })

  it('reads across the border from a side neighbour, and repeats the edge without one', () => {
    const w = 4
    // One plane rising 1 m per pixel eastwards, cut into tiles.
    const tile = (tx: number) => {
      const v = new Float32Array(w * w)
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) v[y * w + x] = x + tx * w
      return grid(v, w)
    }
    expect(readPixel(tile(0), { east: tile(1) }, w - 1, 1, 1).slope).toBe(45)
    expect(readPixel(tile(0), { west: tile(-1) }, 0, 1, 1).slope).toBe(45)
    const alone = (Math.atan(0.5) * 180) / Math.PI
    expect(readPixel(tile(0), {}, w - 1, 1, 1).slope).toBeCloseTo(alone, 4)
  })

  it('fills a corner from the side neighbour, as padElevation does', () => {
    const w = 4
    const tile = (tx: number, ty: number) => {
      const v = new Float32Array(w * w)
      for (let y = 0; y < w; y++) {
        for (let x = 0; x < w; x++) v[y * w + x] = 0.5 * (x + tx * w) + 0.8 * (y + ty * w)
      }
      return grid(v, w)
    }
    // With only the east neighbour, the south-east corner reads the east tile's last row.
    const r = readPixel(tile(0, 0), { east: tile(1, 0) }, w - 1, w - 1, 1)
    const around = new Float32Array(9)
    const value = (x: number, y: number) => 0.5 * x + 0.8 * Math.min(w - 1, y)
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) around[(dy + 1) * 3 + dx + 1] = value(w - 1 + dx, w - 1 + dy)
    }
    expect(r.slope).toBe(slopeDegrees(around, 3, 3, 1)[4])
  })
})

describe('imageGrid and overscaledGrid', () => {
  const rough = image((x, y) => 2000 + 300 * Math.sin(x / 7) * Math.cos(y / 11) + 0.01 * x * y)

  it('imageGrid decodes Terrarium pixels as Float32, like decodeTerrariumTile', () => {
    const g = imageGrid(rough)
    expect(g.size).toBe(SIZE)
    const i = (40 * SIZE + 17) * 4
    const [r = 0, g8 = 0, b = 0] = rough.data.subarray(i, i + 3)
    const metres = r * 256 + g8 + b / 256 - 32768
    expect(g.at(17, 40)).toBe(Math.fround(metres))
  })

  it('overscaledGrid gives the elevations of the overscaled tile, without making it', () => {
    const win = overscaleWindow({ z: 13, x: 11, y: 20 })
    const made = imageGrid({ data: overscaleTerrarium(rough, win), width: SIZE, height: SIZE })
    const lazy = overscaledGrid(rough, win)
    for (const [x, y] of [
      [0, 0],
      [511, 511],
      [300, 40],
      [17, 255],
    ] as const) {
      expect(lazy.at(x, y)).toBe(made.at(x, y))
    }
  })
})

describe('the edge between two enlarged tiles', () => {
  // An even face of 35 degrees that runs east across two planet tiles.
  const cell = 10
  const rise = 2 * cell * Math.tan((35 * Math.PI) / 180)
  const west = overscaledGrid(
    image((x) => 500 + rise * x),
    overscaleWindow({ z: 13, x: 11, y: 20 }),
  )
  const east = overscaledGrid(
    image((x) => 500 + rise * (SIZE + x)),
    overscaleWindow({ z: 13, x: 12, y: 20 }),
  )

  it.each([
    ['the last pixels of one', west, { east }, [509, 510, 511]],
    ['the first pixels of the next', east, { west }, [0, 1, 2]],
  ] as const)('keeps an even face even in %s', (_name, centre, sides, pixels) => {
    for (const x of pixels) {
      expect(readPixel(centre, sides, x, 100, cell).slope, `pixel ${x}`).toBeCloseTo(35, 1)
    }
  })
})

describe('formatSlope', () => {
  const below = (v: number) => v - v * Number.EPSILON
  it.each([
    [0, '0.0'],
    [12.34, '12.3'],
    [12.35, '12.4'],
    [61.27, '61.3'],
    [45, '45.0'],
    [29.96, '29.9'],
    [44.96, '44.9'],
    [31.96, '32.0'],
    ...[30, 35, 40, 45].flatMap((t) => [
      [t - 0.06, (t - 0.06).toFixed(1)],
      [t - 0.04, (t - 0.1).toFixed(1)],
      [t, t.toFixed(1)],
      [t + 0.04, t.toFixed(1)],
      [t + 0.06, (t + 0.1).toFixed(1)],
    ]),
  ] as [number, string][])('shows %f as %s', (degrees, shown) => {
    expect(formatSlope(degrees)).toBe(shown)
  })

  it('shows whole degrees of the same class too', () => {
    expect(formatSlope(31.5, 0)).toBe('32')
    for (const threshold of [30, 35, 40, 45]) {
      for (const degrees of [below(threshold), threshold, threshold - 0.4, threshold - 0.6]) {
        expect(slopeClass(Number(formatSlope(degrees, 0))), String(degrees)).toBe(
          slopeClass(degrees),
        )
      }
    }
  })

  it('never shows a figure of another class than the slope, even one ulp under a threshold', () => {
    for (const threshold of [30, 35, 40, 45]) {
      for (const degrees of [below(threshold), threshold, threshold + 1e-12, threshold - 0.05]) {
        expect(slopeClass(Number(formatSlope(degrees))), String(degrees)).toBe(slopeClass(degrees))
      }
    }
    for (let d = 0; d < 90; d += 0.0137) {
      expect(slopeClass(Number(formatSlope(d)))).toBe(slopeClass(d))
    }
  })
})

/** The figures of a point that has to be read. */
function figures(answer: PointAnswer) {
  if (!answer || answer === 'failed') throw new Error(`Not read: ${answer}`)
  return answer
}

describe('createPointReader', () => {
  const cell = metersPerPixel(tileCentreLatitude(13, ANETO_TILE.y), 13)
  const ramp = image((x) => 2000 + 5 * x)
  const key = `13/${ANETO_TILE.x}/${ANETO_TILE.y}`

  it('reads the z13 tile under the point with the cell size of the class tiles', async () => {
    const { dem, decodeImage } = fakeDem({ [key]: ramp })
    const read = createPointReader({ dem, decodeImage })
    const at = lngLatToTilePixel(ANETO.lng, ANETO.lat, 13)
    const r = figures(await read(ANETO.lng, ANETO.lat))
    expect(r.elevation).toBe(2000 + 5 * (at?.px ?? 0))
    expect(r.slope).toBeCloseTo((Math.atan(5 / cell) * 180) / Math.PI, 4)
    expect(dem.getDemData.mock.calls[0]?.[0]).toEqual(ANETO_TILE)
  })

  it('reads a place where its written figures say, across a pixel edge too', async () => {
    const { dem, decodeImage } = fakeDem({ [key]: ramp })
    const read = createPointReader({ dem, decodeImage })
    const edge = ((ANETO_TILE.x + 271 / 512) / 2 ** 13) * 360 - 180
    const given = {
      lat: ANETO.lat,
      lng: Number(edge.toFixed(5)) > edge ? edge - 1e-7 : edge + 1e-7,
    }
    const written = roundPoint(given)
    const px = (lng: number) => lngLatToTilePixel(lng, ANETO.lat, 13)?.px
    expect(px(given.lng)).not.toBe(px(written.lng))
    expect(await read(given.lng, given.lat)).toEqual(await read(written.lng, written.lat))
  })

  it('reads the overscaled planet tile where there is no regional tile, without encoding it', async () => {
    const parent = image((x, y) => 2400 + 300 * Math.sin(x / 9) + 40 * Math.cos(y / 5))
    const parentKey = `12/${ANETO_TILE.x >> 1}/${ANETO_TILE.y >> 1}`
    const { dem, decodeImage } = fakeDem({}, { [parentKey]: parent })
    const read = createPointReader({ dem, decodeImage })
    // Reference: the overscaled tile as the build makes it, read as a regional tile. Inside the
    // tile only: the reference has no neighbours, the overscaled tile does.
    const made = image(() => 0)
    made.data.set(overscaleTerrarium(parent, overscaleWindow(ANETO_TILE)))
    const ref = fakeDem({ [key]: made })
    const readMade = createPointReader(ref)
    for (const [px, py] of [
      [100, 200],
      [1, 1],
      [510, 300],
    ] as const) {
      const p = pixelCentre(ANETO_TILE, px, py)
      expect(await read(p.lng, p.lat)).toEqual(await readMade(p.lng, p.lat))
    }
  })

  it('decodes a planet parent once for its z13 tiles', async () => {
    const parent = image((x) => 1000 + x)
    const { dem, decodeImage } = fakeDem(
      {},
      { [`12/${ANETO_TILE.x >> 1}/${ANETO_TILE.y >> 1}`]: parent },
    )
    const read = createPointReader({ dem, decodeImage })
    await read(pixelCentre(ANETO_TILE, 200, 200).lng, pixelCentre(ANETO_TILE, 200, 200).lat)
    const sibling = { ...ANETO_TILE, x: ANETO_TILE.x + 1 }
    await read(pixelCentre(sibling, 200, 200).lng, pixelCentre(sibling, 200, 200).lat)
    expect(decodeImage).toHaveBeenCalledTimes(1)
  })

  it('still reads a tile when an earlier read of it was aborted', async () => {
    let release: () => void = () => {}
    const { dem, decodeImage } = fakeDem({ [key]: ramp })
    const real = dem.getDemData.getMockImplementation()
    if (!real) throw new Error('no implementation')
    // Like the real archive, a read given a signal rejects when that signal aborts.
    dem.getDemData.mockImplementation(
      (t, signal?: AbortSignal) =>
        new Promise((resolve, reject) => {
          release = () => resolve(real(t))
          signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const read = createPointReader({ dem, decodeImage })
    const first = new AbortController()
    const a = read(ANETO.lng, ANETO.lat, first.signal)
    first.abort()
    const b = read(ANETO.lng + 0.0001, ANETO.lat, new AbortController().signal)
    release()
    expect(await a).toBeUndefined()
    expect(await b).toBeDefined()
    expect(dem.getDemData).toHaveBeenCalledTimes(1)
  })

  it('is undefined where the DEM has no tile', async () => {
    const { dem, decodeImage } = fakeDem({})
    expect(await createPointReader({ dem, decodeImage })(-150, 0)).toBeUndefined()
  })

  it('is undefined beyond Web Mercator without asking for a tile', async () => {
    const { dem, decodeImage } = fakeDem({})
    expect(await createPointReader({ dem, decodeImage })(0, 89)).toBeUndefined()
    expect(dem.getDemData).not.toHaveBeenCalled()
  })

  it('says the tile failed, with no throw, and retries next time', async () => {
    const { dem, decodeImage } = fakeDem({ [key]: ramp })
    dem.getDemData.mockRejectedValueOnce(new Error('network'))
    const read = createPointReader({ dem, decodeImage })
    expect(await read(ANETO.lng, ANETO.lat)).toBe('failed')
    expect(await read(ANETO.lng, ANETO.lat)).toHaveProperty('slope')
  })

  it('decodes a tile once for repeated reads inside it', async () => {
    const { dem, decodeImage } = fakeDem({ [key]: ramp })
    const read = createPointReader({ dem, decodeImage })
    await read(ANETO.lng, ANETO.lat)
    await read(ANETO.lng + 0.0001, ANETO.lat + 0.0001)
    expect(dem.getDemData).toHaveBeenCalledTimes(1)
    expect(decodeImage).toHaveBeenCalledTimes(1)
  })

  it('reads at another zoom when asked, for the validation tools', async () => {
    const z12 = { z: 12, x: ANETO_TILE.x >> 1, y: ANETO_TILE.y >> 1 }
    const { dem, decodeImage } = fakeDem({ [`12/${z12.x}/${z12.y}`]: ramp })
    const r = figures(await createPointReader({ dem, decodeImage }, 12)(ANETO.lng, ANETO.lat))
    const cell12 = metersPerPixel(tileCentreLatitude(12, z12.y), 12)
    expect(r.slope).toBeCloseTo((Math.atan(5 / cell12) * 180) / Math.PI, 4)
  })
})

describe('createPointReader between the pixels, where a finer tile is painted', () => {
  const cell = metersPerPixel(tileCentreLatitude(13, ANETO_TILE.y), 13)
  const key = `13/${ANETO_TILE.x}/${ANETO_TILE.y}`
  /** The centre of pixel (px, py) of the z15 tile in the north-west corner of the z13 one. */
  const fine = (px: number, py: number) =>
    pixelCentre({ z: 15, x: ANETO_TILE.x * 4, y: ANETO_TILE.y * 4 }, px, py)

  it('interpolates the elevation as it does the slope', async () => {
    const { dem, decodeImage } = fakeDem({ [key]: image((x) => 2000 + 8 * x) })
    const p = fine(401, 200)
    const read = createPointReader({ dem, decodeImage })
    // Pixel 401 of 512 over 128 z13 pixels: its centre is at 99.875 of them.
    expect(figures(await read(p.lng, p.lat, undefined, 15)).elevation).toBeCloseTo(2799, 2)
    expect(figures(await read(p.lng, p.lat)).elevation).toBe(2800)
  })

  it('takes the aspect from the gradients between, not from the bearings, across north', async () => {
    const rise = Math.tan((35 * Math.PI) / 180) * cell
    // West of column 100 the ground falls to 350 degrees, east of it to 10 degrees.
    const tilted = (bearing: number, x: number, y: number) => {
      const a = (bearing * Math.PI) / 180
      return -rise * (x * Math.sin(a) - y * Math.cos(a))
    }
    const folded = image((x, y) =>
      x < 100 ? 3000 + tilted(350, x - 100, y - 50) : 3000 + tilted(10, x - 100, y - 50),
    )
    const { dem, decodeImage } = fakeDem({ [key]: folded })
    const p = fine(401, 200)
    const { aspect } = figures(
      await createPointReader({ dem, decodeImage })(p.lng, p.lat, undefined, 15),
    )
    // The mean of 350 and 10 as numbers would be 180.
    expect(Math.min(aspect as number, 360 - (aspect as number))).toBeLessThan(10)
  })

  it('reads a steep slope with no aspect where the sides of a ridge cancel out', async () => {
    // Gradients of 35 degrees rising east in column 99, and 5/3 of it falling in column 100: they
    // cancel at 99.375, the centre of the z15 pixel 399.
    const rise = Math.tan((35 * Math.PI) / 180) * cell
    const east = (5 / 3) * rise
    const heights = [0, rise, 2 * rise, rise - 2 * east]
    const ridge = image((x) => 3000 + (heights[Math.min(3, Math.max(0, x - 98))] as number))
    const { dem, decodeImage } = fakeDem({ [key]: ridge })
    const p = fine(399, 200)
    const reading = figures(
      await createPointReader({ dem, decodeImage })(p.lng, p.lat, undefined, 15),
    )
    const steeper = (Math.atan((5 / 3) * Math.tan((35 * Math.PI) / 180)) * 180) / Math.PI
    expect(reading.slope).toBeCloseTo(0.625 * 35 + 0.375 * steeper, 1)
    expect(reading.aspect).toBeNaN()
  })

  it('has no aspect where the ground between is flat', async () => {
    const { dem, decodeImage } = fakeDem({ [key]: image(() => 2000) })
    const p = fine(401, 200)
    const reading = figures(
      await createPointReader({ dem, decodeImage })(p.lng, p.lat, undefined, 15),
    )
    expect(reading).toMatchObject({ slope: 0, aspect: Number.NaN })
  })
})

describe('createPointReader at tile borders', () => {
  const y = ANETO_TILE.y
  const cell = metersPerPixel(tileCentreLatitude(13, y), 13)
  // One plane rising 10 m per pixel along x across the whole row of tiles.
  const row = (tx: number) => image((x) => 2000 + 10 * (x + (tx - ANETO_TILE.x) * SIZE))
  const tiles = Object.fromEntries(
    [-1, 0, 1].map((d) => [`13/${ANETO_TILE.x + d}/${y}`, row(ANETO_TILE.x + d)]),
  )
  const expected = (Math.atan(10 / cell) * 180) / Math.PI

  it('reads the full slope on the first and last pixel of a tile', async () => {
    const { dem, decodeImage } = fakeDem(tiles)
    const read = createPointReader({ dem, decodeImage })
    for (const px of [0, SIZE - 1]) {
      const p = pixelCentre(ANETO_TILE, px, 100)
      expect(figures(await read(p.lng, p.lat)).slope).toBeCloseTo(expected, 4)
    }
  })

  it('repeats the edge pixel where a neighbour is missing: half the run', async () => {
    const { dem, decodeImage } = fakeDem({ [`13/${ANETO_TILE.x}/${y}`]: row(ANETO_TILE.x) })
    const read = createPointReader({ dem, decodeImage })
    const p = pixelCentre(ANETO_TILE, SIZE - 1, 100)
    expect(figures(await read(p.lng, p.lat)).slope).toBeCloseTo(
      (Math.atan(5 / cell) * 180) / Math.PI,
      4,
    )
  })

  describe.each([30, 35, 40, 45])('on a plane of %d°', (degrees) => {
    const rise = Math.tan((degrees * Math.PI) / 180) * cell
    // Each side's own plane, rising towards the neighbour, and a pixel on that border.
    const sides = [
      { name: 'west', dx: -1, dy: 0, px: 0, py: 100 },
      { name: 'east', dx: 1, dy: 0, px: SIZE - 1, py: 100 },
      { name: 'north', dx: 0, dy: -1, px: 100, py: 0 },
      { name: 'south', dx: 0, dy: 1, px: 100, py: SIZE - 1 },
    ]
    const setUp = (dx: number, dy: number) => {
      const plane = (tx: number, ty: number) =>
        image((x, y) => 20_000 + rise * (dx * (x + tx * SIZE) + dy * (y + ty * SIZE)))
      return fakeDem({
        [`13/${ANETO_TILE.x}/${y}`]: plane(0, 0),
        [`13/${ANETO_TILE.x + dx}/${y + dy}`]: plane(dx, dy),
      })
    }

    it.each(sides)('reads it whole across the $name border', async ({ dx, dy, px, py }) => {
      const { dem, decodeImage } = setUp(dx, dy)
      const p = pixelCentre(ANETO_TILE, px, py)
      const reading = await createPointReader({ dem, decodeImage })(p.lng, p.lat)
      // Heights come in steps of 1/256 m.
      expect(reading).toMatchObject({ slope: expect.closeTo(degrees, 1) })
    })

    it.each(sides)('gives the elevation and no slope while the $name one fails', async (side) => {
      const { dx, dy, px, py } = side
      const { dem, decodeImage } = setUp(dx, dy)
      const real = dem.getDemData.getMockImplementation()
      if (!real) throw new Error('no implementation')
      let down = true
      dem.getDemData.mockImplementation(async (t, s) => {
        if (down && (t.x !== ANETO_TILE.x || t.y !== y)) throw new Error('network')
        return real(t, s)
      })
      const read = createPointReader({ dem, decodeImage })
      const p = pixelCentre(ANETO_TILE, px, py)
      const failed = await read(p.lng, p.lat)
      down = false
      const whole = figures(await read(p.lng, p.lat))
      expect(failed).toEqual({ elevation: whole.elevation, slope: null, aspect: null })
      expect(whole.slope).toBeCloseTo(degrees, 1)
    })
  })

  it('asks only for the tile itself away from its border', async () => {
    const { dem, decodeImage } = fakeDem(tiles)
    const p = pixelCentre(ANETO_TILE, 200, 200)
    await createPointReader({ dem, decodeImage })(p.lng, p.lat)
    expect(dem.getDemData).toHaveBeenCalledTimes(1)
  })
})
