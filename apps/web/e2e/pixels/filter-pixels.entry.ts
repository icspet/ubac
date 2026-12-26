/**
 * Runs in the page: the filter painter against `tileTerrain` and `matchTerrain` on the same
 * elevation. `filter-pixels.spec.ts` bundles it.
 */
import { PMTiles } from 'pmtiles'
import { ASPECTS } from '../../../../packages/map-engine/src/bulletin/read'
import { decodeImage } from '../../../../packages/map-engine/src/slope/browser-image'
import type { DecodedImage } from '../../../../packages/map-engine/src/slope/core'
import { matchTerrain, type TerrainFilter } from '../../../../packages/map-engine/src/slope/filter'
import { createFilterPainter } from '../../../../packages/map-engine/src/slope/filter-painter'
import { filterUniforms } from '../../../../packages/map-engine/src/slope/filter-shader'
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

async function compare(
  centre: DecodedImage,
  sides: (DecodedImage | undefined)[],
  cell: number,
  filters: TerrainFilter[],
  /** Canvas pixels per elevation pixel, along a side. */
  scale = 1,
  /** As the map is painted, not solid: marked is anything that is not clear. */
  marked = false,
) {
  const size = centre.width
  const out = size * scale
  const canvas = new OffscreenCanvas(out, out)
  const painter = createFilterPainter(canvas)
  painter.upload('centre', { data: centre.data, size })
  const keys = sides.map((side, i) => {
    if (!side) return undefined
    painter.upload(`side${i}`, { data: side.data, size })
    return `side${i}`
  })
  const [north, south, west, east] = sides
  const terrain = tileTerrain(centre, { north, south, west, east }, cell)
  const flat = new OffscreenCanvas(out, out).getContext('2d', { willReadFrequently: true })
  if (!flat) throw new Error('2D canvas is not available')
  const results = []
  for (const filter of filters) {
    const { bitmap, matched } = await painter.paint({
      centre: 'centre',
      sides: keys,
      uniforms: filterUniforms(filter, cell),
      scale,
      solid: !marked,
    })
    flat.clearRect(0, 0, out, out)
    flat.drawImage(bitmap, 0, 0)
    const gpu = flat.getImageData(0, 0, out, out).data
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
    results.push({ different, expected, matched })
  }
  return results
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
      // North, south, west and east, as `compare` takes them.
      const sides = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ].map((at) => plane(64, cell, slope, bearing, at as [number, number]))
      results.push(...(await compare(tile, [], cell, filters)))
      results.push(...(await compare(tile, sides, cell, filters)))
    }
  }
  return results
}

/** The four real z10 tiles around the Aneto, read at cell sizes that put slopes on every limit. */
async function relief(url: string) {
  const archive = new PMTiles(url)
  const tile = async (x: number, y: number) => {
    const read = await archive.getZxy(10, x, y)
    if (!read) throw new Error(`No fixture tile 10/${x}/${y}`)
    return decodeImage(read.data)
  }
  const [nw, ne, sw, se] = await Promise.all([
    tile(513, 377),
    tile(514, 377),
    tile(513, 378),
    tile(514, 378),
  ])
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
    results.push(...(await compare(nw, [undefined, sw, undefined, ne], size, filters)))
    results.push(...(await compare(se, [ne, undefined, sw, undefined], size, filters)))
  }
  // As the map paints: two canvas pixels to each along a side, with the fill and the edge.
  results.push(...(await compare(nw, [undefined, sw, undefined, ne], cell / 3, BANDS, 2, true)))
  return results
}

/** Planes 0.05 degrees off each slope limit and each sector limit. */
async function limits() {
  const cell = 7
  const results = []
  for (const limit of [5, ...LIMITS]) {
    for (const slope of [limit - 0.05, limit + 0.05]) {
      results.push(
        ...(await compare(plane(64, cell, slope, 10), [], cell, [...BANDS, { sectors: ['N'] }])),
      )
    }
  }
  for (let i = 0; i < ASPECTS.length; i++) {
    for (const bearing of [i * 45 + 22.45, i * 45 + 22.55]) {
      results.push(
        ...(await compare(
          plane(64, cell, 35, bearing),
          [],
          cell,
          ASPECTS.map((a) => ({ sectors: [a] })),
        )),
      )
    }
  }
  return results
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

Object.assign(window, { filterPixels: { relief, limits, flat, sum, canvasIsExact } })
