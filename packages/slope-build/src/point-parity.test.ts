import { createDemSource, type DemArchive } from '@ubac/map-engine/dem-source'
import { createPointReader, imageGrid, lngLatToTilePixel, readPixel } from '@ubac/map-engine/point'
import { type DecodedImage, slopeClass, type TileId } from '@ubac/map-engine/slope'
import { describe, expect, it } from 'vitest'
import { classIndex, classTile, type SideNeighbours, tileCellSize } from './class-tile'
import { demTile } from './fixtures'
import { encodePng, readRgbaPng } from './png'

// SC-009 a: the point readout and the class tile give the same class at every pixel, so the
// degrees the card shows always fall in the class the map paints under the point.

const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)
const SMALL = 16
const BASE = 3000

/** Class of every pixel as the readout computes it, with the same neighbours as the build. */
function readoutClasses(centre: DecodedImage, sides: SideNeighbours, cell: number): Uint8Array {
  const grid = (img: DecodedImage | undefined) => (img ? imageGrid(img) : undefined)
  const around = {
    north: grid(sides.north),
    south: grid(sides.south),
    west: grid(sides.west),
    east: grid(sides.east),
  }
  const c = imageGrid(centre)
  const out = new Uint8Array(centre.width * centre.height)
  for (let y = 0; y < centre.height; y++) {
    for (let x = 0; x < centre.width; x++) {
      out[y * centre.width + x] = classIndex(readPixel(c, around, x, y, cell).slope)
    }
  }
  return out
}

describe('readPixel and classTile on test grids', () => {
  const plane = (rise: number, tiles = 0) =>
    demTile(SMALL, (x) => BASE + rise * (x + tiles * SMALL))
  const alongY = (rise: number, tiles = 0) =>
    demTile(SMALL, (_x, y) => BASE + rise * (y + tiles * SMALL))
  const rough = (tx: number, ty: number) =>
    demTile(SMALL, (x, y) => {
      const gx = x + tx * SMALL
      const gy = y + ty * SMALL
      return BASE + 9 * Math.sin(gx * 1.7) * Math.cos(gy * 0.9) + 3.1 * gx - 1.3 * gy
    })

  const cases: [string, DecodedImage, SideNeighbours, number][] = [
    ['flat', demTile(SMALL, () => BASE), {}, 7],
    ['a channel', demTile(SMALL, (x) => BASE + 1.2 * Math.abs(x - 7.5)), {}, 1],
    ['a sharp ridge', demTile(SMALL, (x) => BASE + 100 - Math.abs(x - 8)), {}, 1],
    ['exactly 45 degrees', plane(1), { east: plane(1, 1), west: plane(1, -1) }, 1],
    ['45 degrees with no neighbour', plane(1), {}, 1],
    ['45 degrees along y', alongY(1), { north: alongY(1, -1), south: alongY(1, 1) }, 1],
    [
      'rough ground with all four neighbours',
      rough(0, 0),
      { north: rough(0, -1), south: rough(0, 1), west: rough(-1, 0), east: rough(1, 0) },
      3,
    ],
    [
      'rough ground with only east and north',
      rough(0, 0),
      { north: rough(0, -1), east: rough(1, 0) },
      3,
    ],
    ['rough ground alone', rough(0, 0), {}, 3],
  ]
  for (const threshold of [30, 35, 40, 45]) {
    // Horn slopes are Float32: 1e-9 under a threshold lands on it, 1e-5 under stays under.
    for (const [label, delta] of [
      ['just over', 1e-9],
      ['a hair under, which rounds onto', -1e-9],
      ['just under', -1e-5],
    ] as const) {
      const cell = 1 / tan(threshold + delta)
      cases.push([
        `${label} ${threshold} degrees`,
        plane(1),
        { east: plane(1, 1), west: plane(1, -1) },
        cell,
      ])
    }
  }

  it.each(cases)('agree at every pixel: %s', (_label, centre, sides, cell) => {
    expect(readoutClasses(centre, sides, cell)).toEqual(classTile(centre, sides, cell))
  })

  it('cover each threshold from both sides', () => {
    const at = (t: number, d: number) =>
      classTile(plane(1), { east: plane(1, 1), west: plane(1, -1) }, 1 / tan(t + d))[0]
    expect([30, 35, 40, 45].map((t) => [at(t, -1e-5), at(t, 1e-9)])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ])
  })
})

describe('createPointReader and the build on a synthetic Aneto', () => {
  const SIZE = 512
  const T = { z: 13, x: 4110, y: 3021 }
  const PLANET = 'https://example.test/planet.pmtiles'
  const REGIONAL = 'https://example.test/6-32-23.pmtiles'

  /** Ground at a z13 world pixel: hills and gullies steep enough for every class. */
  const ground13 = (gx: number, gy: number) =>
    2500 + 350 * Math.sin(gx / 41) * Math.cos(gy / 29) + 120 * Math.sin((gx + gy) / 13)
  /** The planet's z12 ground, different on purpose so the overscaled tiles are not a copy. */
  const ground12 = (gx: number, gy: number) =>
    2400 + 500 * Math.sin(gx / 23) * Math.cos(gy / 17) + 60 * Math.cos(gx / 5)
  const tileImage = (t: TileId, ground: (gx: number, gy: number) => number) =>
    demTile(SIZE, (x, y) => ground(t.x * SIZE + x, t.y * SIZE + y))

  // The regional archive has the Aneto tile and the one west of it. The planet has the z12
  // parent of the Aneto tile, so north and east come overscaled from it; south has nothing.
  const images = new Map<ArrayBuffer, DecodedImage>()
  const tileBytes = (img: DecodedImage) => {
    const b = new ArrayBuffer(1)
    images.set(b, img)
    return b
  }
  const archive = (tiles: Record<string, ArrayBuffer>): DemArchive => ({
    getHeader: async () => ({}),
    getZxy: async (z, x, y) => {
      const data = tiles[`${z}/${x}/${y}`]
      return data ? { data } : undefined
    },
  })
  const archives: Record<string, DemArchive> = {
    [PLANET]: archive({
      '12/2055/1510': tileBytes(tileImage({ z: 12, x: 2055, y: 1510 }, ground12)),
    }),
    [REGIONAL]: archive({
      '13/4110/3021': tileBytes(tileImage(T, ground13)),
      '13/4109/3021': tileBytes(tileImage({ ...T, x: 4109 }, ground13)),
    }),
  }
  // Fake decoder: the parity claim is class parity through the shared maths. The browser canvas
  // decoder is not covered here, only by the 5 pixels of the e2e.
  const decodeImage = async (b: ArrayBuffer) => {
    const img = images.get(b)
    if (!img) throw new Error('not a test image')
    return img
  }
  const source = createDemSource({
    planetUrl: PLANET,
    regionalUrl: (x, y) => (x === 32 && y === 23 ? REGIONAL : 'https://example.test/none.pmtiles'),
    openArchive: (url) => {
      const a = archives[url]
      if (!a) throw new Error(`unexpected archive ${url}`)
      return a
    },
    decodeImage,
    encodePng,
  })

  /** A DEM tile as `dem-reader` gives it to the build: overscaled tiles go through the PNG. */
  async function buildImage(t: TileId): Promise<DecodedImage | undefined> {
    const dem = await source.getDemTile(t)
    if (!dem) return undefined
    return dem.source === 'planet-overscaled'
      ? readRgbaPng(new Uint8Array(dem.data))
      : decodeImage(dem.data)
  }

  async function buildClasses(t: TileId): Promise<Uint8Array> {
    const centre = await buildImage(t)
    if (!centre) throw new Error('no centre tile')
    const side = (dx: number, dy: number) => buildImage({ z: t.z, x: t.x + dx, y: t.y + dy })
    const sides = {
      north: await side(0, -1),
      south: await side(0, 1),
      west: await side(-1, 0),
      east: await side(1, 0),
    }
    return classTile(centre, sides, tileCellSize(t))
  }

  async function readClasses(t: TileId): Promise<{ classes: Uint8Array; nearThreshold: number }> {
    const read = createPointReader({ dem: source, decodeImage })
    const n = 2 ** t.z
    const classes = new Uint8Array(SIZE * SIZE)
    let nearThreshold = 0
    for (let py = 0; py < SIZE; py++) {
      const fy = (t.y + (py + 0.5) / SIZE) / n
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI
      for (let px = 0; px < SIZE; px++) {
        const lng = ((t.x + (px + 0.5) / SIZE) / n) * 360 - 180
        const at = lngLatToTilePixel(lng, lat, 13)
        if (at?.px !== px || at.py !== py)
          throw new Error(`pixel ${px}, ${py} maps to ${at?.px}, ${at?.py}`)
        const r = await read(lng, lat)
        if (!r || r === 'failed' || r.slope === null) throw new Error(`no reading at ${px}, ${py}`)
        classes[py * SIZE + px] = classIndex(r.slope)
        if ([30, 35, 40, 45].some((c) => Math.abs(r.slope - c) < 0.01)) nearThreshold++
      }
    }
    return { classes, nearThreshold }
  }

  it.each([
    ['a regional tile with regional, overscaled and missing neighbours', T],
    ['an overscaled tile with a regional neighbour', { ...T, x: 4111 }],
  ])(
    'give the same class at every pixel of %s',
    async (_label, t) => {
      const built = await buildClasses(t)
      const { classes, nearThreshold } = await readClasses(t)
      // Every class is there, and pixels within 0.01 degrees of a threshold are too.
      expect(new Set(built).size).toBe(5)
      expect(nearThreshold).toBeGreaterThan(20)
      let diff = 0
      for (let i = 0; i < built.length; i++) if (built[i] !== classes[i]) diff++
      expect(diff).toBe(0)
    },
    60_000,
  )

  it('class indices follow slopeClass', () => {
    expect([29.99, 30, 35, 40, 45].map((d) => [slopeClass(d), classIndex(d)])).toEqual([
      [null, 0],
      [30, 1],
      [35, 2],
      [40, 3],
      [45, 4],
    ])
  })
})
