/**
 * Runs in the page: the filter painter against `tileTerrain` and `matchTerrain` on the same
 * elevation. `filter-pixels.spec.ts` bundles it.
 */
import { PMTiles } from 'pmtiles'
import { ASPECTS } from '../../../../packages/map-engine/src/bulletin/read'
import { decodeImage } from '../../../../packages/map-engine/src/slope/browser-image'
import type { DecodedImage } from '../../../../packages/map-engine/src/slope/core'
import { matchTerrain, type TerrainFilter } from '../../../../packages/map-engine/src/slope/filter'
import { matchFar } from '../../../../packages/map-engine/src/slope/filter-far'
import { createFilterPainter } from '../../../../packages/map-engine/src/slope/filter-painter'
import { filterUniforms } from '../../../../packages/map-engine/src/slope/filter-shader'
import {
  groundBetween,
  type Neighbour,
  neighbourOffset,
  pixelAround,
} from '../../../../packages/map-engine/src/slope/interpolate'
import { imageGrid } from '../../../../packages/map-engine/src/slope/point'
import { metersPerPixel } from '../../../../packages/map-engine/src/slope/slope'
import { isPendingPixel, tileTerrain } from '../../../../packages/map-engine/src/slope/terrain'

const rawOf = (metres: number) => Math.round((metres + 32768) * 256)

/** A Terrarium tile from a function of the pixel. */
function terrarium(size: number, metres: (x: number, y: number) => number): DecodedImage {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = rawOf(metres(x, y))
      data.set([v >> 16, (v >> 8) & 255, v & 255, 255], (y * size + x) * 4)
    }
  }
  return { data, width: size, height: size }
}

/** A plane of `slope` degrees falling towards `bearing`. */
function plane(
  size: number,
  cell: number,
  slope: number,
  bearing: number,
  /** Tiles east and south of the first one, so that neighbours carry the same plane on. */
  [east, south]: readonly [number, number] = [0, 0],
): DecodedImage {
  const rise = Math.tan((slope * Math.PI) / 180) * cell
  const a = (bearing * Math.PI) / 180
  return terrarium(
    size,
    (x, y) => 2000 - rise * ((x + east * size) * Math.sin(a) - (y + south * size) * Math.cos(a)),
  )
}

/** The elevation tiles beside the one painted, by where they are. */
type Around = Partial<Record<Neighbour, DecodedImage>>

/** How a finer tile covers its z13 tile: its corner and side in z13 pixels, and its own zoom. */
interface Window {
  x0: number
  y0: number
  side: number
  /** Painted pixels per z13 pixel along a side. */
  scale: number
}

async function paintAll(
  centre: DecodedImage,
  around: Around,
  cell: number,
  filters: TerrainFilter[],
  { x0, y0, side, scale }: Window,
  /** As the map is painted, not solid: marked is anything that is not clear. */
  marked: boolean,
  between: boolean,
) {
  const size = centre.width
  const out = side * scale
  const canvas = new OffscreenCanvas(1, 1)
  const painter = createFilterPainter(canvas)
  painter.upload('centre', { data: centre.data, size })
  const keys: Partial<Record<Neighbour, string>> = {}
  for (const [name, image] of Object.entries(around) as [Neighbour, DecodedImage][]) {
    painter.upload(name, { data: image.data, size })
    keys[name] = name
  }
  const flat = new OffscreenCanvas(out, out).getContext('2d', { willReadFrequently: true })
  if (!flat) throw new Error('2D canvas is not available')
  const painted = []
  for (const filter of filters) {
    const { bitmap, matched } = await painter.paint({
      centre: 'centre',
      around: keys,
      uniforms: filterUniforms(filter, cell, between),
      window: [x0, y0, side],
      scale,
      solid: !marked,
    })
    flat.clearRect(0, 0, out, out)
    flat.drawImage(bitmap, 0, 0)
    painted.push({ filter, matched, gpu: flat.getImageData(0, 0, out, out).data })
  }
  return painted
}

/** A z13 tile: each painted pixel is one of its own, as `tileTerrain` gives it. */
async function compare(
  centre: DecodedImage,
  around: Around,
  cell: number,
  filters: TerrainFilter[],
  scale = 1,
  marked = false,
) {
  const size = centre.width
  const out = size * scale
  const terrain = tileTerrain(centre, around, cell)
  const window = { x0: 0, y0: 0, side: size, scale }
  const painted = await paintAll(centre, around, cell, filters, window, marked, false)
  return painted.map(({ filter, matched, gpu }) => {
    let different = 0
    let expected = 0
    for (let p = 0; p < out * out; p++) {
      // The pixel of the tile that this one of the canvas stands for.
      const x = Math.floor((p % out) / scale)
      const y = Math.floor(Math.floor(p / out) / scale)
      const i = y * size + x
      // Under a slope maximum, nothing is claimed where the window reaches a missing side.
      const unsure = filter.slopeMax !== undefined && isPendingPixel(terrain, x, y)
      const want =
        !unsure &&
        matchTerrain(
          filter,
          terrain.elevation[i] as number,
          terrain.slope[i] as number,
          terrain.aspect[i] as number,
        ) === 'match'
      if (want) expected += 1
      if (want !== (gpu[p * 4 + 3] as number) > (marked ? 0 : 127)) different += 1
    }
    return { different, expected, matched }
  })
}

/**
 * A tile finer than z13: each painted pixel is what the point card reads at its centre, and the
 * edge is drawn where the card stops matching, across the border of the tile too.
 */
async function compareBetween(
  centre: DecodedImage,
  around: Around,
  cell: number,
  filters: TerrainFilter[],
  window: Window,
) {
  const { x0, y0, side, scale } = window
  const size = centre.width
  const out = side * scale
  const grids = Object.fromEntries(
    Object.entries(around).map(([name, image]) => [name, imageGrid(image)]),
  )
  const at = pixelAround(imageGrid(centre), grids, cell)
  const has = (dx: number, dy: number) =>
    Object.keys(around).some((name) => String(neighbourOffset(name as Neighbour)) === `${dx},${dy}`)
  const low = (v: number) => v <= 0
  const high = (v: number) => v >= size - 1
  /** Whether the slope of a z13 pixel needs ground that is not in memory. */
  const unsure = (x: number, y: number) => {
    if ((low(x) && !has(-1, 0)) || (high(x) && !has(1, 0))) return true
    if ((low(y) && !has(0, -1)) || (high(y) && !has(0, 1))) return true
    const past = x < 0 || x >= size || y < 0 || y >= size
    const dx = low(x) ? -1 : high(x) ? 1 : 0
    const dy = low(y) ? -1 : high(y) ? 1 : 0
    return past && dx !== 0 && dy !== 0 && !has(dx, dy)
  }
  // One painted pixel past each side, for the edge.
  const wide = out + 2
  const ground: ReturnType<typeof groundBetween>[] = []
  const pending = new Uint8Array(wide * wide)
  for (let j = 0; j < wide; j++) {
    const y = y0 + (j - 0.5) / scale - 0.5
    for (let i = 0; i < wide; i++) {
      const x = x0 + (i - 0.5) / scale - 0.5
      ground.push(groundBetween(at, x, y))
      const [l, t] = [Math.floor(x), Math.floor(y)]
      pending[j * wide + i] = Number(
        unsure(l, t) || unsure(l + 1, t) || unsure(l, t + 1) || unsure(l + 1, t + 1),
      )
    }
  }
  const painted = await paintAll(centre, around, cell, filters, window, true, true)
  return painted.map(({ filter, matched, gpu }) => {
    const want = ground.map(
      ({ elevation, slope, aspect }, i) =>
        !(filter.slopeMax !== undefined && pending[i]) &&
        matchTerrain(filter, elevation, slope, aspect) === 'match',
    )
    // Along a side that is not in memory the tile's own pixel answers past it.
    const inTile = (i: number, noSide: boolean, atBorder: boolean) =>
      noSide && atBorder ? Math.min(out, Math.max(1, i)) : i
    const wanted = (i: number, j: number) =>
      want[
        inTile(j, !has(0, j < 1 ? -1 : 1), j < 1 ? y0 === 0 : y0 + side === size) * wide +
          inTile(i, !has(i < 1 ? -1 : 1, 0), i < 1 ? x0 === 0 : x0 + side === size)
      ]
    let different = 0
    let expected = 0
    for (let j = 1; j <= out; j++) {
      for (let i = 1; i <= out; i++) {
        const alpha = gpu[((j - 1) * out + i - 1) * 4 + 3] as number
        const marked = want[j * wide + i] as boolean
        const edge =
          marked && !(wanted(i - 1, j) && wanted(i + 1, j) && wanted(i, j - 1) && wanted(i, j + 1))
        if (marked) expected += 1
        // The fill is 38 % opaque and its edge 95 %.
        if (alpha > 0 !== marked || alpha > 170 !== edge) different += 1
      }
    }
    return { different, expected, matched }
  })
}

const LIMITS = [30, 35, 40, 45]
const BANDS: TerrainFilter[] = [
  ...LIMITS.map((slopeMin) => ({ sectors: [], slopeMin })),
  ...LIMITS.map((slopeMax) => ({ sectors: [], slopeMax })),
]

/** A 2 and a 20 degree plane under the flat filter, with no side in memory and with all four. */
async function flat() {
  const cell = 7
  const filters: TerrainFilter[] = [{ sectors: [], slopeMax: 5 }]
  const results = []
  for (const slope of [2, 20]) {
    for (const bearing of [0, 90]) {
      const tile = plane(64, cell, slope, bearing)
      const sides = Object.fromEntries(
        (['north', 'south', 'west', 'east'] as const).map((name) => [
          name,
          plane(64, cell, slope, bearing, neighbourOffset(name)),
        ]),
      )
      results.push(...(await compare(tile, {}, cell, filters)))
      results.push(...(await compare(tile, sides, cell, filters)))
    }
  }
  return results
}

/** The four real z10 tiles around the Aneto. */
async function aneto(url: string) {
  const archive = new PMTiles(url)
  const tile = async (x: number, y: number) => {
    const read = await archive.getZxy(10, x, y)
    if (!read) throw new Error(`No fixture tile 10/${x}/${y}`)
    return decodeImage(read.data)
  }
  return Promise.all([tile(513, 377), tile(514, 377), tile(513, 378), tile(514, 378)])
}

/** The real tiles read at cell sizes that put slopes on every limit. */
async function relief(url: string) {
  const [nw, ne, sw, se] = await aneto(url)
  const cell = metersPerPixel(42.6, 10)
  const results = []
  // At the real cell size these pixels are gentle: at a fraction of it, the same ground is steep.
  for (const size of [cell, cell / 3]) {
    const filters: TerrainFilter[] = [
      ...BANDS,
      { sectors: ['N', 'NE'], slopeMin: 30, slopeMax: 45, elevationMin: 2200 },
      { sectors: ['S', 'W'], elevationMin: 2000, elevationMax: 2800 },
      // Gentle ground, where the repeated edge of a missing side would pass for it.
      { sectors: [], slopeMax: 5 },
      ...ASPECTS.map((a) => ({ sectors: [a] })),
    ]
    // All four neighbours' worth: each tile with the two it has, so two edges repeat.
    results.push(...(await compare(nw, { south: sw, east: ne }, size, filters)))
    results.push(...(await compare(se, { north: ne, west: sw }, size, filters)))
  }
  // As the map paints: two canvas pixels to each along a side, with the fill and the edge.
  results.push(...(await compare(nw, { south: sw, east: ne }, cell / 3, BANDS, 2, true)))
  return results
}

/** Planes 0.05 degrees off each slope limit and each sector limit. */
async function limits() {
  const cell = 7
  const results = []
  for (const limit of [5, ...LIMITS]) {
    for (const slope of [limit - 0.05, limit + 0.05]) {
      results.push(
        ...(await compare(plane(64, cell, slope, 10), {}, cell, [...BANDS, { sectors: ['N'] }])),
      )
    }
  }
  for (let i = 0; i < ASPECTS.length; i++) {
    for (const bearing of [i * 45 + 22.45, i * 45 + 22.55]) {
      results.push(
        ...(await compare(
          plane(64, cell, 35, bearing),
          {},
          cell,
          ASPECTS.map((a) => ({ sectors: [a] })),
        )),
      )
    }
  }
  return results
}

/**
 * The same ground painted as z14 and z15 tiles, at the borders of the z13 tile: between two of
 * them, between two z13 tiles, at their corner, and where a tile beside them is not in memory.
 */
async function finer(url: string) {
  const [nw, ne, sw, se] = await aneto(url)
  const cell = metersPerPixel(42.6, 10) / 3
  // Fewer than at z13: each tile takes the software GPU of CI and the CPU a while.
  const filters: TerrainFilter[] = [
    { sectors: [], slopeMin: 30 },
    { sectors: [], slopeMax: 45 },
    { sectors: ['N', 'NE'], slopeMin: 30, slopeMax: 45, elevationMin: 2200 },
    { sectors: ['S', 'W'], elevationMin: 2000, elevationMax: 2800 },
    { sectors: [], slopeMax: 5 },
    { sectors: ['E', 'SW', 'NW'] },
  ]
  const east = { east: ne, south: sw, southEast: se }
  const west = { west: sw, north: ne, northWest: nw }
  const z14 = { side: 256, scale: 2 }
  const z15 = { side: 128, scale: 4 }
  const cases: [DecodedImage, Around, Window][] = [
    // The quarter at the corner the four tiles share, and the one beside it inside the tile.
    [nw, east, { x0: 256, y0: 256, ...z14 }],
    [se, west, { x0: 0, y0: 0, ...z14 }],
    [nw, east, { x0: 384, y0: 384, ...z15 }],
    [se, west, { x0: 0, y0: 0, ...z15 }],
    // Nothing beside it in memory, and only one side of the corner.
    [se, {}, { x0: 0, y0: 0, ...z15 }],
    [se, { north: ne, west: sw }, { x0: 0, y0: 0, ...z15 }],
  ]
  const results = []
  for (const [centre, around, window] of cases) {
    results.push(...(await compareBetween(centre, around, cell, filters, window)))
  }
  return results
}

/** Planes 0.05 degrees off each slope limit and each sector limit, between the pixels. */
async function finerLimits() {
  const cell = 7
  const window = { x0: 16, y0: 16, side: 32, scale: 2 }
  const results = []
  for (const limit of [5, ...LIMITS]) {
    for (const slope of [limit - 0.05, limit + 0.05]) {
      const tile = plane(64, cell, slope, 10)
      results.push(
        ...(await compareBetween(tile, {}, cell, [...BANDS, { sectors: ['N'] }], window)),
      )
    }
  }
  for (let i = 0; i < ASPECTS.length; i++) {
    for (const bearing of [i * 45 + 22.45, i * 45 + 22.55]) {
      const filters = ASPECTS.map((a) => ({ sectors: [a] }))
      results.push(
        ...(await compareBetween(plane(64, cell, 35, bearing), {}, cell, filters, window)),
      )
    }
  }
  // A ridge whose sides cancel out at a painted pixel: steep, and of no aspect there.
  const rise = Math.tan((35 * Math.PI) / 180) * cell
  const heights = [0, rise, 2 * rise, rise - (10 / 3) * rise]
  const ridge = terrarium(64, (x) => 2000 + (heights[Math.min(3, Math.max(0, x - 22))] as number))
  const filters: TerrainFilter[] = [
    { sectors: [], slopeMin: 35, slopeMax: 45 },
    { sectors: [...ASPECTS] },
    ...ASPECTS.map((a) => ({ sectors: [a] })),
  ]
  const fine = { x0: 16, y0: 16, side: 16, scale: 4 }
  results.push(...(await compareBetween(ridge, {}, cell, filters, fine)))
  return results
}

/**
 * Real z10 relief painted as a tile under z13, with invented classes: marked is what `matchFar`
 * says of each pixel and its class.
 */
async function far(url: string) {
  const [nw, ne, sw] = await aneto(url)
  const size = nw.width
  const cell = metersPerPixel(42.6, 10) / 3
  // Every class, in squares of 8 pixels.
  const steepest = (i: number) => (((i % size) >> 3) + (Math.floor(i / size) >> 3)) % 5
  const classes = new Uint8ClampedArray(size * size * 4)
  for (let i = 0; i < size * size; i++) classes[i * 4] = steepest(i)
  const around = { south: sw, east: ne }
  const terrain = tileTerrain(nw, around, cell)
  const canvas = new OffscreenCanvas(1, 1)
  const painter = createFilterPainter(canvas)
  painter.upload('centre', { data: nw.data, size })
  painter.upload('south', { data: sw.data, size })
  painter.upload('east', { data: ne.data, size })
  painter.upload('classes', { data: classes, size })
  const flat = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })
  if (!flat) throw new Error('2D canvas is not available')
  const filters: TerrainFilter[] = [
    { sectors: [], slopeMin: 30, slopeMax: 45 },
    { sectors: [], slopeMin: 35 },
    { sectors: [], slopeMin: 45 },
    { sectors: [], slopeMin: 50 },
    { sectors: [], slopeMax: 30 },
    { sectors: [], slopeMax: 25 },
    { sectors: [], slopeMax: 5 },
    { sectors: [], slopeMin: 20, slopeMax: 35 },
    { sectors: ['N', 'NE'], slopeMin: 30, elevationMin: 2200 },
  ]
  const results = []
  for (const filter of filters) {
    const uniforms = filterUniforms(filter, cell, false, true)
    const { bitmap, matched } = await painter.paint({
      centre: 'centre',
      around: { south: 'south', east: 'east' },
      classes: 'classes',
      uniforms,
      window: [0, 0, size],
      scale: 1,
      solid: true,
    })
    flat.clearRect(0, 0, size, size)
    flat.drawImage(bitmap, 0, 0)
    const gpu = flat.getImageData(0, 0, size, size).data
    let different = 0
    let expected = 0
    for (let i = 0; i < size * size; i++) {
      const unsure =
        uniforms.wholeWindow === 1 && isPendingPixel(terrain, i % size, Math.floor(i / size))
      const want =
        !unsure &&
        matchFar(
          filter,
          terrain.elevation[i] as number,
          terrain.slope[i] as number,
          terrain.aspect[i] as number,
          steepest(i),
        ) === 'match'
      if (want) expected += 1
      if (want !== (gpu[i * 4 + 3] as number) > 127) different += 1
    }
    results.push({ different, expected, matched })
  }
  return results
}

/**
 * Each allocation that fails, asked for twice in a row: what was refused once is not taken as
 * done the next time.
 */
async function noRoom() {
  const size = 64
  const tile = { data: plane(size, 7, 35, 10).data, size }
  const proto = WebGL2RenderingContext.prototype
  const real = {
    texImage2D: proto.texImage2D as (...args: unknown[]) => void,
    framebufferTexture2D: proto.framebufferTexture2D,
    deleteTexture: proto.deleteTexture,
  }
  let deleted = 0
  proto.deleteTexture = function (texture) {
    deleted += 1
    real.deleteTexture.call(this, texture)
  }
  /** Asks for a level no texture has, so that this format gets no room. */
  const refuse = (format: number) => {
    proto.texImage2D = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      if (args[2] === format) args[1] = -1
      real.texImage2D.apply(this, args)
    }
  }
  const twice = async (run: () => unknown) => {
    const before = deleted
    const thrown: string[] = []
    for (let i = 0; i < 2; i++) {
      try {
        await run()
      } catch (error) {
        thrown.push(String(error))
      }
    }
    Object.assign(proto, { ...real, deleteTexture: proto.deleteTexture })
    return { thrown, deleted: deleted - before }
  }
  const painting = () => {
    const painter = createFilterPainter(new OffscreenCanvas(1, 1))
    painter.upload('centre', tile)
    return () =>
      painter.paint({
        centre: 'centre',
        around: {},
        uniforms: filterUniforms({ sectors: [], slopeMin: 30 }, 7),
        window: [0, 0, size],
        scale: 1,
        solid: true,
      })
  }
  try {
    const painter = createFilterPainter(new OffscreenCanvas(1, 1))
    refuse(WebGL2RenderingContext.RGBA8)
    const elevation = await twice(() => painter.upload('centre', tile))
    const ground = painting()
    refuse(WebGL2RenderingContext.RGBA32I)
    const texture = await twice(ground)
    const found = painting()
    proto.framebufferTexture2D = () => {}
    const framebuffer = await twice(found)
    return { elevation, texture, framebuffer }
  } finally {
    Object.assign(proto, real)
  }
}

/** Every value of a real tile as the browser reads it, for a sum that any change would move. */
async function sum(url: string) {
  const read = await new PMTiles(url).getZxy(10, 514, 377)
  if (!read) throw new Error('No fixture tile 10/514/377')
  const { data } = await decodeImage(read.data)
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(data))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** What a canvas gives back of one colour: whether this browser adds noise to it. */
function canvasIsExact() {
  const ctx = new OffscreenCanvas(8, 8).getContext('2d')
  if (!ctx) throw new Error('2D canvas is not available')
  ctx.fillStyle = 'rgb(100 100 100)'
  ctx.fillRect(0, 0, 8, 8)
  return ctx.getImageData(0, 0, 8, 8).data.every((value, i) => value === (i % 4 === 3 ? 255 : 100))
}

Object.assign(window, {
  filterPixels: { relief, limits, flat, far, finer, finerLimits, noRoom, sum, canvasIsExact },
})
