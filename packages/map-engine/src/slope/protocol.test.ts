import { describe, expect, it, vi } from 'vitest'
import { slopeColor } from './classify'
import { pixelAt, planeDeps } from './plane-fixture'
import {
  bytesLookup,
  fetchTileAndNeighbours,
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

  it('names the tile and the decoder error when the centre tile cannot be decoded', async () => {
    const { deps } = fakeDeps(rampTile(0))
    deps.decodeImage = async () => {
      throw new Error('The source image could not be decoded.')
    }
    // The worker passes only error.message across, so the cause must be in the message.
    await expect(slopeTilePng({ z: 8, x: 128, y: 94 }, deps)).rejects.toThrow(
      'Could not decode tile 8/128/94: The source image could not be decoded.',
    )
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

  it('treats a neighbour that fails to load as missing: the border repeats the edge pixel', async () => {
    const { deps, encoded } = rowDeps(() => true)
    const getTile = deps.getTile
    deps.getTile = async (t, signal) => {
      if (t.x !== 2051) throw new Error('network')
      return getTile(t, signal)
    }
    await expect(slopeTilePng({ z, x: 2051, y }, deps)).resolves.toBeInstanceOf(ArrayBuffer)
    const want = Array.from(slopeColor(40.5))
    expect(classAt(encoded[0], 200, 200)).toEqual(want)
    // The east border sees half the run, as before neighbours were used.
    expect(classAt(encoded[0], SIZE - 1, 200)).toEqual(
      Array.from(slopeColor((Math.atan(0.5 * Math.tan((40.5 * Math.PI) / 180)) * 180) / Math.PI)),
    )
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

describe('slopeTilePng with a plane rising in x and y', () => {
  const z = 12
  const origin = { x: 2051, y: 1496 }
  const cell = metersPerPixel(tileCentreLatitude(z, origin.y), z)
  // Gradient hypot(a, b) / cell = tan(40.5 degrees), split between x and y.
  const run = Math.tan((40.5 * Math.PI) / 180) * cell
  const [a, b] = [run * 0.6, run * 0.8]
  const want = Array.from(slopeColor(40.5))
  const last = SIZE - 1

  it('keeps the same class along every border of the middle tile and its neighbours', async () => {
    const { deps, encoded } = planeDeps(origin, a, b)
    const tiles = [-1, 0, 1].flatMap((oy) => [-1, 0, 1].map((ox) => ({ ox, oy })))
    for (const { ox, oy } of tiles) {
      await slopeTilePng({ z, x: origin.x + ox, y: origin.y + oy }, deps)
    }
    for (const out of encoded) {
      for (const [px, py] of [
        [0, 200],
        [last, 200],
        [200, 0],
        [200, last],
      ] as const) {
        expect(pixelAt(out, px, py)).toEqual(want)
      }
    }
  })

  it('paints the four corner pixels from the side neighbours, by design', async () => {
    const { deps, encoded } = planeDeps(origin, a, b)
    await slopeTilePng({ z, ...origin }, deps)
    // Corners are not fetched: the ring corner repeats a side neighbour's edge pixel, so the
    // class may differ from the plane's by one step, but never goes transparent.
    for (const [px, py] of [
      [0, 0],
      [last, 0],
      [0, last],
      [last, last],
    ] as const) {
      expect(pixelAt(encoded[0], px, py)[3]).toBe(255)
    }
    expect(pixelAt(encoded[0], 200, 200)).toEqual(want)
  })
})

describe('low zoom, where neighbours wrap onto the tile itself', () => {
  it('bytesLookup keeps the tile bytes when a neighbour entry is a gap', async () => {
    const bytes = new ArrayBuffer(8)
    const get = bytesLookup({ z: 0, x: 0, y: 0 }, bytes, new Array(8).fill(undefined))
    expect(await get({ z: 0, x: 0, y: 0 })).toBe(bytes)
    const z1 = bytesLookup({ z: 1, x: 0, y: 0 }, bytes, new Array(8).fill(undefined))
    expect(await z1({ z: 1, x: 0, y: 0 })).toBe(bytes)
  })

  it('fetches each distinct tile once at z0 and z1, and 5 tiles at most elsewhere', async () => {
    for (const [z, distinct] of [
      [0, 1],
      [1, 3],
    ] as const) {
      const { deps, getCalls } = planeDeps({ x: 0, y: 0 }, 1, 1)
      const { bytes, neighbours } = await fetchTileAndNeighbours({ z, x: 0, y: 0 }, deps.getTile)
      expect(getCalls).toHaveLength(distinct)
      expect(bytes).toBeDefined()
      expect(neighbours).toHaveLength(8)
    }
  })

  it('computes a z0 tile from shared bytes, decoding them once', async () => {
    const { deps, encoded } = planeDeps({ x: 0, y: 0 }, 1, 1)
    const { bytes, neighbours } = await fetchTileAndNeighbours({ z: 0, x: 0, y: 0 }, deps.getTile)
    const decodeImage = vi.fn(deps.decodeImage)
    const lookup = {
      ...deps,
      decodeImage,
      getTile: bytesLookup({ z: 0, x: 0, y: 0 }, bytes, neighbours),
    }
    await slopeTilePng({ z: 0, x: 0, y: 0 }, lookup)
    expect(decodeImage).toHaveBeenCalledTimes(1)
    expect(encoded).toHaveLength(1)
  })
})

describe('fetchTileAndNeighbours', () => {
  const tile = { z: 12, x: 2051, y: 1496 }

  it('asks for the tile and its 4 side neighbours only', async () => {
    const { deps, getCalls } = planeDeps(tile, 1, 1)
    await fetchTileAndNeighbours(tile, deps.getTile)
    expect(getCalls).toHaveLength(5)
    expect(getCalls.some((t) => t.x !== tile.x && t.y !== tile.y)).toBe(false)
  })

  it('cancels the neighbour fetches when the tile is missing', async () => {
    const signals: AbortSignal[] = []
    const getTile = async (t: { x: number; y: number }, signal?: AbortSignal) => {
      if (signal && (t.x !== tile.x || t.y !== tile.y)) signals.push(signal)
      return t.x === tile.x && t.y === tile.y ? undefined : new ArrayBuffer(1)
    }
    const out = await fetchTileAndNeighbours(tile, getTile)
    expect(out).toEqual({ bytes: undefined, neighbours: [] })
    expect(signals.length).toBeGreaterThan(0)
    expect(signals.every((s) => s.aborted)).toBe(true)
  })

  it('cancels the neighbour fetches when the tile fails', async () => {
    const signals: AbortSignal[] = []
    const getTile = async (t: { x: number; y: number }, signal?: AbortSignal) => {
      if (t.x === tile.x && t.y === tile.y) throw new Error('network')
      if (signal) signals.push(signal)
      return new ArrayBuffer(1)
    }
    await expect(fetchTileAndNeighbours(tile, getTile)).rejects.toThrow('network')
    expect(signals.every((s) => s.aborted)).toBe(true)
  })

  it('aborts the neighbour fetches when the request is aborted', async () => {
    const request = new AbortController()
    const seen: AbortSignal[] = []
    const getTile = (t: { x: number; y: number }, signal?: AbortSignal) =>
      new Promise<ArrayBuffer>((_resolve, reject) => {
        if (t.x !== tile.x || t.y !== tile.y) seen.push(signal as AbortSignal)
        signal?.addEventListener('abort', () => reject(signal.reason))
      })
    const pending = fetchTileAndNeighbours(tile, getTile, request.signal)
    request.abort(new Error('gone'))
    await expect(pending).rejects.toThrow('gone')
    expect(seen.length).toBe(4)
    expect(seen.every((s) => s.aborted)).toBe(true)
  })
})
