import { describe, expect, it } from 'vitest'
import { slopeColor } from './classify'
import {
  neighbourTile,
  parseSlopeUrl,
  type SlopeTileDeps,
  type SlopeTileTiming,
  slopeTilePng,
  tileCentreLatitude,
} from './protocol'
import { metersPerPixel } from './slope'

const SIZE = 512

/** Terrarium bytes for an elevation in metres. */
function terrarium(metres: number): [number, number, number] {
  const v = Math.round((metres + 32768) * 256)
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256]
}

/** Fixture tile: a plane rising `rise` metres per pixel along x, as RGBA. */
function rampTile(rise: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = terrarium(1000 + x * rise)
      rgba.set([r, g, b, 255], (y * SIZE + x) * 4)
    }
  }
  return rgba
}

function fakeDeps(tile: Uint8ClampedArray | undefined) {
  const encoded: { rgba: Uint8ClampedArray; width: number; height: number }[] = []
  const deps: SlopeTileDeps = {
    getTile: async () => (tile ? new ArrayBuffer(8) : undefined),
    decodeImage: async () => ({ data: tile as Uint8ClampedArray, width: SIZE, height: SIZE }),
    encodePng: async (rgba, width, height) => {
      encoded.push({ rgba, width, height })
      return new ArrayBuffer(4)
    },
  }
  return { deps, encoded }
}

describe('parseSlopeUrl', () => {
  it('reads z, x and y', () => {
    expect(parseSlopeUrl('ubac-slope://12/2051/1496')).toEqual({ z: 12, x: 2051, y: 1496 })
  })

  it('rejects other shapes', () => {
    expect(() => parseSlopeUrl('ubac-slope://12/2051')).toThrow()
    expect(() => parseSlopeUrl('pmtiles://12/2051/1496')).toThrow()
    expect(() => parseSlopeUrl('ubac-slope://2/4/0')).toThrow()
  })
})

describe('tileCentreLatitude', () => {
  it('is 0 at the middle of the single z0 tile', () => {
    expect(tileCentreLatitude(0, 0)).toBeCloseTo(0, 6)
  })

  it('mirrors north and south at z1', () => {
    expect(tileCentreLatitude(1, 0)).toBeCloseTo(66.51, 1)
    expect(tileCentreLatitude(1, 1)).toBeCloseTo(-66.51, 1)
  })

  it('clamps the top row of a deep zoom to the Web Mercator limit', () => {
    expect(tileCentreLatitude(20, 0)).toBe(85.0511)
  })
})

describe('slopeTilePng', () => {
  it('paints a 40 degree plane with the 40 degree class colour', async () => {
    const z = 12
    const y = 1496
    const cell = metersPerPixel(tileCentreLatitude(z, y), z)
    const { deps, encoded } = fakeDeps(rampTile(Math.tan((40.5 * Math.PI) / 180) * cell))
    const png = await slopeTilePng({ z, x: 2051, y }, deps)
    expect(png.byteLength).toBe(4)
    const out = encoded[0]
    expect(out?.width).toBe(SIZE)
    const px = (SIZE * 100 + 200) * 4
    expect(Array.from(out?.rgba.slice(px, px + 4) ?? [])).toEqual(Array.from(slopeColor(40.5)))
  })

  it('leaves flat ground transparent', async () => {
    const { deps, encoded } = fakeDeps(rampTile(0))
    await slopeTilePng({ z: 12, x: 2051, y: 1496 }, deps)
    expect(Array.from(encoded[0]?.rgba.slice(0, 4) ?? [])).toEqual([0, 0, 0, 0])
  })

  it('returns a transparent tile when the archive has no tile', async () => {
    const { deps, encoded } = fakeDeps(undefined)
    await expect(slopeTilePng({ z: 3, x: 0, y: 0 }, deps)).resolves.toBeInstanceOf(ArrayBuffer)
    expect(encoded[0]?.rgba.every((v) => v === 0)).toBe(true)
    expect(encoded[0]?.width).toBe(SIZE)
  })

  it('still classifies slope on the clamped polar row', async () => {
    const z = 20
    const cell = metersPerPixel(85.0511, z)
    const { deps, encoded } = fakeDeps(rampTile(Math.tan((40.5 * Math.PI) / 180) * cell))
    await slopeTilePng({ z, x: 0, y: 0 }, deps)
    const px = (SIZE * 100 + 200) * 4
    expect(Array.from(encoded[0]?.rgba.slice(px, px + 4) ?? [])).toEqual(
      Array.from(slopeColor(40.5)),
    )
  })
})

describe('slopeTilePng timing', () => {
  /** Rolling terrain so every class is hit, not just flat transparent pixels. */
  function ruggedTile(): Uint8ClampedArray {
    const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const [r, g, b] = terrarium(2000 + 900 * Math.sin(x / 9) * Math.cos(y / 11))
        rgba.set([r, g, b, 255], (y * SIZE + x) * 4)
      }
    }
    return rgba
  }

  it('reports decode, compute and encode time per tile', async () => {
    const { deps } = fakeDeps(ruggedTile())
    const timings: SlopeTileTiming[] = []
    deps.onTiming = (t) => timings.push(t)
    await slopeTilePng({ z: 12, x: 2051, y: 1496 }, deps)
    expect(timings).toHaveLength(1)
    expect(timings[0]?.computeMs).toBeGreaterThan(0)
  })

  // Reported, not asserted: the runner's CPU decides the figure. Compute above 4 ms per tile is
  // why this work runs in a worker (T008); the budget on the main thread is in e2e/perf.spec.ts.
  it('measures a 512 px tile (median of 15)', async () => {
    const { deps } = fakeDeps(ruggedTile())
    const runs: number[] = []
    deps.onTiming = (t) => runs.push(t.computeMs)
    for (let i = 0; i < 15; i++) await slopeTilePng({ z: 12, x: 2051, y: 1496 }, deps)
    const median = [...runs].sort((a, b) => a - b)[Math.floor(runs.length / 2)] ?? Number.NaN
    console.info(`slope compute per 512 px tile: median ${median.toFixed(2)} ms`)
    expect(median).toBeGreaterThan(0)
  })
})

describe('neighbourTile', () => {
  it('steps to the next tile and wraps around the antimeridian', () => {
    expect(neighbourTile({ z: 3, x: 2, y: 4 }, 1, -1)).toEqual({ z: 3, x: 3, y: 3 })
    expect(neighbourTile({ z: 3, x: 0, y: 4 }, -1, 0)).toEqual({ z: 3, x: 7, y: 4 })
    expect(neighbourTile({ z: 3, x: 7, y: 4 }, 1, 1)).toEqual({ z: 3, x: 0, y: 5 })
  })

  it('has none past the poles', () => {
    expect(neighbourTile({ z: 3, x: 2, y: 0 }, 0, -1)).toBeUndefined()
    expect(neighbourTile({ z: 3, x: 2, y: 7 }, 0, 1)).toBeUndefined()
  })
})

describe('slopeTilePng across tile borders', () => {
  const z = 12
  const y = 1496
  const cell = metersPerPixel(tileCentreLatitude(z, y), z)
  const rise = Math.tan((40.5 * Math.PI) / 180) * cell
  const classAt = (rgba: Uint8ClampedArray | undefined, px: number, py: number) =>
    Array.from(rgba?.slice((py * SIZE + px) * 4, (py * SIZE + px) * 4 + 4) ?? [])

  /** A plane rising `rise` m per pixel along x, continuing across the tiles of one row. */
  function rowDeps(have: (x: number) => boolean) {
    const images = new Map<ArrayBuffer, Uint8ClampedArray>()
    const encoded: Uint8ClampedArray[] = []
    const deps: SlopeTileDeps = {
      getTile: async (t) => {
        if (!have(t.x) || t.y !== y) return undefined
        const bytes = new ArrayBuffer(8)
        const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
        for (let py = 0; py < SIZE; py++) {
          for (let px = 0; px < SIZE; px++) {
            const [r, g, b] = terrarium(1000 + (px + (t.x - 2051) * SIZE) * rise)
            rgba.set([r, g, b, 255], (py * SIZE + px) * 4)
          }
        }
        images.set(bytes, rgba)
        return bytes
      },
      decodeImage: async (bytes) => ({
        data: images.get(bytes) as Uint8ClampedArray,
        width: SIZE,
        height: SIZE,
      }),
      encodePng: async (rgba) => {
        encoded.push(rgba)
        return new ArrayBuffer(4)
      },
    }
    return { deps, encoded }
  }

  it('gives the same class on both sides of the border, with no halved gradient', async () => {
    const { deps, encoded } = rowDeps(() => true)
    await slopeTilePng({ z, x: 2051, y }, deps)
    await slopeTilePng({ z, x: 2052, y }, deps)
    const want = Array.from(slopeColor(40.5))
    for (const row of [0, 200, SIZE - 1]) {
      expect(classAt(encoded[0], SIZE - 1, row)).toEqual(want)
      expect(classAt(encoded[1], 0, row)).toEqual(want)
    }
  })

  it('falls back to the edge pixel where a neighbour is missing, without throwing', async () => {
    const { deps, encoded } = rowDeps((x) => x === 2051)
    await expect(slopeTilePng({ z, x: 2051, y }, deps)).resolves.toBeInstanceOf(ArrayBuffer)
    // Interior is unchanged; the border pixel sees half the run, so it is a gentler class.
    expect(classAt(encoded[0], 200, 200)).toEqual(Array.from(slopeColor(40.5)))
    expect(classAt(encoded[0], SIZE - 1, 200)).not.toEqual(Array.from(slopeColor(40.5)))
  })

  it('treats a neighbour that fails to load as missing', async () => {
    const { deps, encoded } = rowDeps(() => true)
    const getTile = deps.getTile
    deps.getTile = async (t, signal) => {
      if (t.x !== 2051) throw new Error('network')
      return getTile(t, signal)
    }
    await expect(slopeTilePng({ z, x: 2051, y }, deps)).resolves.toBeInstanceOf(ArrayBuffer)
    expect(encoded).toHaveLength(1)
  })

  it('stops when aborted while neighbours load', async () => {
    const { deps, encoded } = rowDeps(() => true)
    const controller = new AbortController()
    const getTile = deps.getTile
    deps.getTile = async (t, signal) => {
      const bytes = await getTile(t, signal)
      if (t.x !== 2051) controller.abort()
      return bytes
    }
    await expect(slopeTilePng({ z, x: 2051, y }, deps, controller.signal)).rejects.toBeDefined()
    expect(encoded).toHaveLength(0)
  })
})
