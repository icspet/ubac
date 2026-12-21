import { homedir } from 'node:os'
import { join } from 'node:path'
import { fromUrl } from 'geotiff'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import {
  ATTRIBUTION_URL,
  COVERAGE_URL,
  COVERAGE_ZOOM,
  parseAttribution,
  parseCoverageTile,
  sourcesAt,
  tilePosition,
} from '../../../packages/map-engine/src/coverage'
import {
  type DecodedImage,
  decodeTerrariumTile,
  metersPerPixel,
  NEIGHBOUR_OFFSETS,
  padElevation,
  slopeDegreesPadded,
  tileCentreLatitude,
} from '../../../packages/map-engine/src/slope'
import { classIndex } from '../../../packages/slope-build/src/class-tile'
import { fileSource } from '../../../packages/slope-build/src/fixture'
import { decodeImage } from '../../../packages/slope-build/src/image'
import { readClassPng } from '../../../packages/slope-build/src/png'
import { ICGC_CELL_M, ICGC_DTM_URL, toUtm31 } from './icgc'

/**
 * Card #128: why do 5 of the 48 random points of T018 fall more than 3 degrees outside the class
 * tile? For each point, prints the Mapterhorn source under it, whether the built tile still
 * matches the current code, the tile edge distance, the grid alignment against the ICGC model
 * (best shift of the elevation surface) and the slope the ICGC model gives when resampled to the
 * z13 and z14 grids. Needs network and the built archives in UBAC_SLOPE_DIR.
 */
const SLOPE_DIR = process.env.UBAC_SLOPE_DIR ?? join(homedir(), 'ubac-data', 'slope')

const MISSES = [
  { name: 'Comaloforno', lat: 42.58708, lon: 0.81479 },
  { name: 'Pedraforca', lat: 42.24123, lon: 1.69883 },
  { name: 'Besiberri Sud', lat: 42.61691, lon: 0.84447 },
  { name: 'Montsent de Pallars', lat: 42.67568, lon: 1.25532 },
  { name: 'Tuc de Colomers', lat: 42.65693, lon: 0.96289 },
]

const fraction = (lat: number, lon: number, z: number) => {
  const n = 2 ** z
  const fx = ((lon + 180) / 360) * n
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n
  return { fx, fy }
}
const latLon = (fx: number, fy: number, z: number): [number, number] => {
  const n = 2 ** z
  return [
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * fy) / n))) * 180) / Math.PI,
    (fx / n) * 360 - 180,
  ]
}

const open = new Map<string, PMTiles>()
const regional = (name: string) => {
  let a = open.get(name)
  if (!a) {
    a = new PMTiles(`https://download.mapterhorn.com/${name}.pmtiles`)
    open.set(name, a)
  }
  return a
}

async function demAt(z: number, x: number, y: number, archive: PMTiles) {
  const got = await archive.getZxy(z, x, y)
  return got ? decodeImage(got.data) : undefined
}

/** Slope in degrees of the pixel `(px, py)` of tile z/x/y from the 4 side neighbours. */
async function slopeAtPixel(z: number, x: number, y: number, px: number, py: number, name: string) {
  const archive = regional(name)
  const centre = await demAt(z, x, y, archive)
  if (!centre) return undefined
  const sides = new Map<string, DecodedImage | undefined>()
  for (const [dx, dy] of [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ] as const)
    sides.set(`${dx},${dy}`, await demAt(z, x + dx, y + dy, archive))
  const size = centre.width
  const elevation = decodeTerrariumTile(centre.data)
  const padded = padElevation(
    elevation,
    size,
    NEIGHBOUR_OFFSETS.map(([dx, dy]) => sides.get(`${dx},${dy}`)?.data),
  )
  const cell = metersPerPixel(tileCentreLatitude(z, y), z)
  const slope = slopeDegreesPadded(padded, size, size, cell)
  return { elevation, cell, value: slope[py * size + px] as number }
}

test('why the five misses miss', async () => {
  const tiff = await fromUrl(ICGC_DTM_URL)
  const image = await tiff.getImage()
  const [x0, y0] = image.getOrigin()
  const rawAttribution = (await (await fetch(ATTRIBUTION_URL)).json()) as Record<string, unknown>[]
  const attribution = parseAttribution(rawAttribution)
  const coverage = new PMTiles(COVERAGE_URL)
  const out: string[] = []

  for (const p of MISSES) {
    const z = 13
    const { fx, fy } = fraction(p.lat, p.lon, z)
    const x = Math.floor(fx)
    const y = Math.floor(fy)
    const px = Math.floor((fx - x) * 512)
    const py = Math.floor((fy - y) * 512)
    const edge = Math.min(px, py, 511 - px, 511 - py)
    const name = `6-${x >> 7}-${y >> 7}`

    const cp = tilePosition(p.lon, p.lat, COVERAGE_ZOOM)
    const ctile = await coverage.getZxy(COVERAGE_ZOOM, cp.x, cp.y)
    const ids = ctile
      ? sourcesAt(await parseCoverageTile(new Uint8Array(ctile.data)), cp.fx, cp.fy)
      : []
    const infos = ids.map((id) => {
      const a = attribution.find((s) => s.source === id)
      const year = rawAttribution.find((s) => s.source === id)?.access_year
      return `${id} ${a?.resolution} m (${a?.name}, accessed ${year})`
    })

    const archive = new PMTiles(fileSource(join(SLOPE_DIR, `slope-${name}.pmtiles`)))
    const built = await archive.getZxy(z, x, y)
    const builtClass = built
      ? (readClassPng(new Uint8Array(built.data)).indices[py * 512 + px] as number)
      : -1
    const z13 = await slopeAtPixel(z, x, y, px, py, name)
    if (!z13) throw new Error(`No z13 DEM tile for ${p.name}`)
    const nowClass = classIndex(z13.value)

    const f14 = fraction(p.lat, p.lon, 14)
    const x14 = Math.floor(f14.fx)
    const y14 = Math.floor(f14.fy)
    const p14x = Math.floor((f14.fx - x14) * 512)
    const p14y = Math.floor((f14.fy - y14) * 512)
    const z14 = await slopeAtPixel(14, x14, y14, p14x, p14y, name)

    const { e, n } = toUtm31(p.lat, p.lon)
    const col = Math.floor((e - (x0 ?? 0)) / ICGC_CELL_M)
    const row = Math.floor(((y0 ?? 0) - n) / ICGC_CELL_M)
    const reach = 60
    const size = 2 * reach + 1
    const [band] = (await tiff.readRasters({
      window: [col - reach, row - reach, col + reach + 1, row + reach + 1],
      samples: [0],
    })) as unknown as [ArrayLike<number>]
    const cellAt = (c: number, r: number) => band?.[r * size + c] as number
    const icgcAt = (lat: number, lon: number) => {
      const u = toUtm31(lat, lon)
      const cc = (u.e - (x0 ?? 0)) / ICGC_CELL_M - col + reach - 0.5
      const rr = ((y0 ?? 0) - u.n) / ICGC_CELL_M - row + reach - 0.5
      const c0 = Math.floor(cc)
      const r0 = Math.floor(rr)
      if (c0 < 0 || r0 < 0 || c0 + 1 >= size || r0 + 1 >= size) return Number.NaN
      const tc = cc - c0
      const tr = rr - r0
      return (
        cellAt(c0, r0) * (1 - tc) * (1 - tr) +
        cellAt(c0 + 1, r0) * tc * (1 - tr) +
        cellAt(c0, r0 + 1) * (1 - tc) * tr +
        cellAt(c0 + 1, r0 + 1) * tc * tr
      )
    }

    const icgcSlope = (zoom: number, f: { fx: number; fy: number }, cell: number) => {
      const cx = Math.floor(f.fx) + (Math.floor((f.fx % 1) * 512) + 0.5) / 512
      const cy = Math.floor(f.fy) + (Math.floor((f.fy % 1) * 512) + 0.5) / 512
      const g: number[] = []
      for (const dy of [-1, 0, 1])
        for (const dx of [-1, 0, 1]) {
          const [la, lo] = latLon(cx + dx / 512, cy + dy / 512, zoom)
          g.push(icgcAt(la, lo))
        }
      const v = (i: number) => g[i] as number
      const dzdx = (v(2) + 2 * v(5) + v(8) - (v(0) + 2 * v(3) + v(6))) / (8 * cell)
      const dzdy = (v(6) + 2 * v(7) + v(8) - (v(0) + 2 * v(1) + v(2))) / (8 * cell)
      return (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI
    }
    const icgc13 = icgcSlope(13, fraction(p.lat, p.lon, 13), z13.cell)
    const icgc14 = z14 ? icgcSlope(14, f14, z14.cell) : Number.NaN

    const rms = (sx: number, sy: number) => {
      let sum = 0
      let count = 0
      for (let j = -15; j <= 15; j++)
        for (let i = -15; i <= 15; i++) {
          const ix = px + i
          const iy = py + j
          if (ix < 0 || iy < 0 || ix > 511 || iy > 511) continue
          const [la, lo] = latLon(x + (ix + 0.5 + sx) / 512, y + (iy + 0.5 + sy) / 512, 13)
          const ref = icgcAt(la, lo)
          if (!Number.isFinite(ref)) continue
          const d = (z13.elevation[iy * 512 + ix] as number) - ref
          sum += d * d
          count++
        }
      return Math.sqrt(sum / count)
    }
    let best = { sx: 0, sy: 0, r: rms(0, 0) }
    const r0 = best.r
    for (let sx = -2; sx <= 2; sx += 0.5)
      for (let sy = -2; sy <= 2; sy += 0.5) {
        const r = rms(sx, sy)
        if (r < best.r) best = { sx, sy, r }
      }
    const icgcHere = icgcAt(p.lat, p.lon)
    const mElev = z13.elevation[py * 512 + px] as number

    out.push(
      [
        `## ${p.name} ${p.lat}, ${p.lon}`,
        `tile 13/${x}/${y} px ${px},${py} edge distance ${edge} px; archive ${name}`,
        `sources, finest first by coverage: ${infos.join('; ')}`,
        `built class ${builtClass}, class from current code ${nowClass}, slope z13 ${z13.value.toFixed(1)}`,
        `z14 slope ${z14?.value.toFixed(1)}; ICGC resampled to z13 grid ${icgc13.toFixed(1)}, to z14 grid ${icgc14.toFixed(1)}`,
        `elevation: Mapterhorn z13 ${mElev.toFixed(1)}, ICGC bilinear ${icgcHere.toFixed(1)}`,
        `elevation RMS over 31x31 z13 px: ${r0.toFixed(2)} m at no shift, best ${best.r.toFixed(2)} m at shift (${best.sx}, ${best.sy}) px = (${(best.sx * z13.cell).toFixed(1)}, ${(best.sy * z13.cell).toFixed(1)}) m`,
      ].join('\n'),
    )
  }
  console.log(`\n${out.join('\n\n')}\n`)
  expect(out).toHaveLength(MISSES.length)
}, 600_000)
