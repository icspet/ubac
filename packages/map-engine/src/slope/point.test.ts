import { describe, expect, it, vi } from 'vitest'
import { slopeColor } from './classify'
import { slopeTilePng } from './core'
import { pixelAt, planeDeps } from './plane-fixture'
import { createPointReader, lngLatToTilePixel, readoutZoom, readPixel } from './point'
import { tileCentreLatitude } from './protocol'
import { metersPerPixel, slopeDegrees } from './slope'

const SIZE = 512

/** RGBA Terrarium pixels for a plane rising `rise` metres per pixel eastwards from `base`. */
function terrariumRamp(base: number, rise: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = (base + rise * x + 32768) * 256
      const i = (y * SIZE + x) * 4
      rgba[i] = Math.floor(v / 65536) % 256
      rgba[i + 1] = Math.floor(v / 256) % 256
      rgba[i + 2] = Math.floor(v) % 256
      rgba[i + 3] = 255
    }
  }
  return rgba
}

describe('lngLatToTilePixel', () => {
  it('puts the origin of the world at the corner of tile 0/0/0', () => {
    expect(lngLatToTilePixel(-180, 85, 0)).toMatchObject({ tile: { z: 0, x: 0, y: 0 }, px: 0 })
  })

  it('finds the tile and pixel of Aneto at zoom 12', () => {
    const at = lngLatToTilePixel(0.6563, 42.6314, 12)
    expect(at?.tile).toEqual({ z: 12, x: 2055, y: 1510 })
    expect(at?.px).toBeGreaterThanOrEqual(0)
    expect(at?.px).toBeLessThan(512)
    expect(at?.py).toBeGreaterThanOrEqual(0)
    expect(at?.py).toBeLessThan(512)
  })

  it('wraps longitudes past the antimeridian', () => {
    expect(lngLatToTilePixel(190, 0, 3)?.tile.x).toBe(lngLatToTilePixel(-170, 0, 3)?.tile.x)
  })

  it('has no tile beyond Web Mercator or for non-finite input', () => {
    expect(lngLatToTilePixel(0, 86, 5)).toBeUndefined()
    expect(lngLatToTilePixel(Number.NaN, 0, 5)).toBeUndefined()
  })
})

describe('readPixel', () => {
  it('reads the slope the layer would paint for the same pixel', () => {
    const w = 8
    const grid = new Float32Array(w * w)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) grid[y * w + x] = 30 * x + 5 * y * y
    const painted = slopeDegrees(grid, w, w, 20)
    for (const [px, py] of [
      [3, 3],
      [0, 0],
      [7, 4],
      [2, 7],
    ] as const) {
      const r = readPixel(grid, w, w, px, py, 20)
      expect(r.slope).toBeCloseTo(painted[py * w + px] ?? NaN, 4)
      expect(r.elevation).toBe(grid[py * w + px])
    }
  })

  it('gives 45 degrees where the ground rises one cell size per pixel', () => {
    const w = 5
    const grid = new Float32Array(w * w)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) grid[y * w + x] = 10 * x
    expect(readPixel(grid, w, w, 2, 2, 10).slope).toBeCloseTo(45, 4)
  })

  it('gives 0 degrees on flat ground', () => {
    expect(readPixel(new Float32Array(25).fill(1200), 5, 5, 2, 2, 10)).toEqual({
      elevation: 1200,
      slope: 0,
    })
  })
})

describe('createPointReader', () => {
  const decodeImage = async () => ({ data: terrariumRamp(2000, 10), width: SIZE, height: SIZE })

  it('returns elevation and slope using the cell size the slope layer uses', async () => {
    const lat = 42.6314
    const at = lngLatToTilePixel(0.6563, lat, 11)
    if (!at) throw new Error('no tile')
    const read = createPointReader({ getTile: async () => new ArrayBuffer(1), decodeImage })
    const r = await read(0.6563, lat, 11)
    expect(r?.elevation).toBeCloseTo(2000 + 10 * at.px, 2)
    const cell = metersPerPixel(tileCentreLatitude(at.tile.z, at.tile.y), 11)
    const expected = (Math.atan(10 / cell) * 180) / Math.PI
    expect(r?.slope).toBeCloseTo(expected, 3)
  })

  it('still reads a tile when an earlier read of it was aborted', async () => {
    let release: (b: ArrayBuffer) => void = () => {}
    // Like the real archive, a fetch given a signal rejects when that signal aborts.
    const getTile = vi.fn(
      (_tile: unknown, signal?: AbortSignal) =>
        new Promise<ArrayBuffer>((resolve, reject) => {
          release = resolve
          signal?.addEventListener('abort', () => reject(new Error('aborted')))
        }),
    )
    const read = createPointReader({ getTile, decodeImage })
    const first = new AbortController()
    const a = read(0.6563, 42.6314, 11, first.signal)
    first.abort()
    const b = read(0.6564, 42.6314, 11, new AbortController().signal)
    release(new ArrayBuffer(1))
    expect(await a).toBeUndefined()
    expect(await b).toBeDefined()
    expect(getTile).toHaveBeenCalledTimes(1)
  })

  it('is undefined where the archive has no tile', async () => {
    const read = createPointReader({ getTile: async () => undefined, decodeImage })
    expect(await read(-150, 0, 8)).toBeUndefined()
  })

  it('is undefined beyond Web Mercator without asking for a tile', async () => {
    const getTile = vi.fn(async () => new ArrayBuffer(1))
    expect(await createPointReader({ getTile, decodeImage })(0, 89, 8)).toBeUndefined()
    expect(getTile).not.toHaveBeenCalled()
  })

  it('is undefined, not a throw, when the tile fails, and retries next time', async () => {
    const getTile = vi
      .fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue(new ArrayBuffer(1))
    const read = createPointReader({ getTile, decodeImage })
    expect(await read(0.6563, 42.6314, 11)).toBeUndefined()
    expect(await read(0.6563, 42.6314, 11)).toBeDefined()
  })

  it('decodes a tile once for repeated reads inside it', async () => {
    const decode = vi.fn(decodeImage)
    const getTile = vi.fn(async () => new ArrayBuffer(1))
    const read = createPointReader({ getTile, decodeImage: decode })
    await read(0.6563, 42.6314, 11)
    await read(0.6564, 42.6315, 11)
    expect(getTile).toHaveBeenCalledTimes(1)
    expect(decode).toHaveBeenCalledTimes(1)
  })
})

describe('createPointReader at tile borders', () => {
  const z = 11
  const cell = metersPerPixel(tileCentreLatitude(z, 755), z)
  // One plane rising 10 m per pixel along x across the whole row of tiles.
  const elevationOf = (tx: number, px: number) => 2000 + 10 * (px + tx * SIZE)
  const tiles = new Map<ArrayBuffer, number>()
  const getTile = async (t: { x: number; y: number }) => {
    if (t.y !== 755) return undefined
    const bytes = new ArrayBuffer(1)
    tiles.set(bytes, t.x)
    return bytes
  }
  const decode = async (bytes: ArrayBuffer) => {
    const tx = tiles.get(bytes) ?? 0
    const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = Math.round((elevationOf(tx, x) + 32768) * 256)
        rgba.set(
          [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256, 255],
          (y * SIZE + x) * 4,
        )
      }
    }
    return { data: rgba, width: SIZE, height: SIZE }
  }
  const expected = (Math.atan(10 / cell) * 180) / Math.PI

  it('reads the full slope on the first and last pixel of a tile', async () => {
    const read = createPointReader({ getTile, decodeImage: decode })
    const west = lngLatToTilePixel(0.6563, 42.6314, z)
    if (!west) throw new Error('no tile')
    // Aim at pixel columns 0 and SIZE - 1 of the tile by stepping across its width.
    const tileWidthDeg = 360 / 2 ** z
    const x0 = (west.tile.x * 360) / 2 ** z - 180
    for (const frac of [0.0001, 0.9999]) {
      const r = await read(x0 + tileWidthDeg * frac, 42.6314, z)
      expect(r?.slope).toBeCloseTo(expected, 3)
    }
  })

  it('still reads when a neighbour is missing', async () => {
    const read = createPointReader({
      getTile: async (t) => (t.x === 1027 ? getTile(t) : undefined),
      decodeImage: decode,
    })
    const x0 = (1027 * 360) / 2 ** z - 180
    const r = await read(x0 + (360 / 2 ** z) * 0.9999, 42.6314, z)
    // The east border repeats the edge pixel: half the run, so half the gradient.
    expect(r?.slope).toBeCloseTo((Math.atan(5 / cell) * 180) / Math.PI, 3)
  })

  it('agrees with the layer at the corner pixels, which both fill from the side neighbours', async () => {
    const zoom = 12
    const origin = { x: 2051, y: 1496 }
    const tileCell = metersPerPixel(tileCentreLatitude(zoom, origin.y), zoom)
    const run = Math.tan((38 * Math.PI) / 180) * tileCell
    const { deps, encoded } = planeDeps(origin, run * 0.6, run * 0.8)
    await slopeTilePng({ z: zoom, ...origin }, deps)
    const read = createPointReader(deps)
    const n = 2 ** zoom
    for (const [px, py] of [
      [0, 0],
      [SIZE - 1, 0],
      [0, SIZE - 1],
      [SIZE - 1, SIZE - 1],
    ] as const) {
      // Centre of that pixel.
      const lng = ((origin.x + (px + 0.5) / SIZE) / n) * 360 - 180
      const fy = (origin.y + (py + 0.5) / SIZE) / n
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI
      expect(lngLatToTilePixel(lng, lat, zoom)).toMatchObject({ px, py })
      const r = await read(lng, lat, zoom)
      expect(pixelAt(encoded[0], px, py)).toEqual(Array.from(slopeColor(r?.slope ?? 0)))
    }
  })
})

describe('readoutZoom', () => {
  it('follows the painted tile zoom and stops at the archive max zoom', () => {
    expect(readoutZoom(11.6)).toBe(11)
    expect(readoutZoom(16.2)).toBe(12)
    expect(readoutZoom(-1)).toBe(0)
  })
})
