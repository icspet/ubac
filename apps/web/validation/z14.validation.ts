import { homedir } from 'node:os'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import {
  ATTRIBUTION_URL,
  COVERAGE_URL,
  parseAttribution,
  parseCoverageTile,
  sourcesAt,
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
import { classIndex, classTile, tileCellSize } from '../../../packages/slope-build/src/class-tile'
import { fileSource } from '../../../packages/slope-build/src/fixture'
import { decodeImage } from '../../../packages/slope-build/src/image'
import { readClassPng, writeClassPng } from '../../../packages/slope-build/src/png'
import { candidatePoints, POINTS_PER_MASSIF } from './class-points'
import { CLASS_NAMES, classOf, distanceToClass, TOLERANCE_DEGREES } from './class-tile-tolerance'
import { openIcgc } from './icgc'
import { POINTS } from './points'

/**
 * Card #128: does z14 class tiles (Mapterhorn z14, 3.5 m pixels) read closer to the ICGC 5 m
 * model than z13 on the 53 points of T018, and what would z14 cost in archive bytes? Needs
 * network and the built archives in UBAC_SLOPE_DIR. Prints the numbers; asserts nothing about
 * them (the decision is the card's).
 */
const SLOPE_DIR = process.env.UBAC_SLOPE_DIR ?? join(homedir(), 'ubac-data', 'slope')
const FINE_M = 2

const fraction = (lat: number, lon: number, z: number) => {
  const n = 2 ** z
  return {
    fx: ((lon + 180) / 360) * n,
    fy: ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n,
  }
}

const archives = new Map<string, PMTiles>()
const regional = (name: string) => {
  let a = archives.get(name)
  if (!a) {
    a = new PMTiles(`https://download.mapterhorn.com/${name}.pmtiles`)
    archives.set(name, a)
  }
  return a
}
const dems = new Map<string, Promise<DecodedImage | undefined>>()
const dem = (z: number, x: number, y: number) => {
  const name = `6-${x >> (z - 6)}-${y >> (z - 6)}`
  const key = `${z}/${x}/${y}`
  let p = dems.get(key)
  if (!p) {
    p = regional(name)
      .getZxy(z, x, y)
      .then((got) => (got ? decodeImage(got.data) : undefined))
    dems.set(key, p)
  }
  return p
}
async function demWithSides(z: number, x: number, y: number) {
  const centre = await dem(z, x, y)
  if (!centre) throw new Error(`No DEM tile ${z}/${x}/${y}`)
  const [north, south, west, east] = await Promise.all([
    dem(z, x, y - 1),
    dem(z, x, y + 1),
    dem(z, x - 1, y),
    dem(z, x + 1, y),
  ])
  return { centre, sides: { north, south, west, east } }
}

/** Slope in degrees under a point at zoom z, from the regional archive. */
async function slopeAt(lat: number, lon: number, z: number) {
  const { fx, fy } = fraction(lat, lon, z)
  const x = Math.floor(fx)
  const y = Math.floor(fy)
  const px = Math.floor((fx - x) * 512)
  const py = Math.floor((fy - y) * 512)
  const { centre, sides } = await demWithSides(z, x, y)
  const by: Record<string, DecodedImage | undefined> = {
    '0,-1': sides.north,
    '0,1': sides.south,
    '-1,0': sides.west,
    '1,0': sides.east,
  }
  const padded = padElevation(
    decodeTerrariumTile(centre.data),
    512,
    NEIGHBOUR_OFFSETS.map(([dx, dy]) => by[`${dx},${dy}`]?.data),
  )
  const cell = metersPerPixel(tileCentreLatitude(z, y), z)
  return slopeDegreesPadded(padded, 512, 512, cell)[py * 512 + px] as number
}

const BANDS = [
  ['<30', 0, 30],
  ['30-35', 30, 35],
  ['35-40', 35, 40],
  ['40-45', 40, 45],
  ['>=45', 45, 91],
] as const

test('z14 against z13 on the T018 points, and the size of z14', async () => {
  const readIcgc = await openIcgc()
  type Pt = { name: string; lat: number; lon: number; ref: number }
  const points: Pt[] = []
  const add = async (p: { name: string; lat: number; lon: number }) => {
    try {
      points.push({ ...p, ref: (await readIcgc(p.lat, p.lon)).slope5m })
      return true
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('ICGC has no data')) return false
      throw error
    }
  }
  for (const p of POINTS) await add(p)
  for (const candidates of candidatePoints()) {
    let kept = 0
    for (const p of candidates) {
      if (kept === POINTS_PER_MASSIF) break
      if (await add(p)) kept++
    }
  }

  const rows: Record<
    string,
    { n: number; e13: number; e14: number; low13: number; low14: number }
  > = {}
  const fail13: string[] = []
  const fail14: string[] = []
  const lines: string[] = []
  for (const p of points) {
    const s13 = await slopeAt(p.lat, p.lon, 13)
    const s14 = await slopeAt(p.lat, p.lon, 14)
    const band = BANDS.find(([, lo, hi]) => p.ref >= lo && p.ref < hi)?.[0] as string
    rows[band] ??= { n: 0, e13: 0, e14: 0, low13: 0, low14: 0 }
    const r = rows[band] as NonNullable<(typeof rows)[string]>
    r.n++
    r.e13 += Math.abs(s13 - p.ref)
    r.e14 += Math.abs(s14 - p.ref)
    if (classIndex(s13) < classOf(p.ref)) r.low13++
    if (classIndex(s14) < classOf(p.ref)) r.low14++
    const g13 = distanceToClass(p.ref, classIndex(s13))
    const g14 = distanceToClass(p.ref, classIndex(s14))
    if (g13 >= TOLERANCE_DEGREES) fail13.push(p.name)
    if (g14 >= TOLERANCE_DEGREES) {
      fail14.push(p.name)
    }
    if (g13 >= TOLERANCE_DEGREES || g14 >= TOLERANCE_DEGREES)
      lines.push(
        `${p.name} ${p.lat}, ${p.lon}: ICGC ${p.ref.toFixed(1)} (${CLASS_NAMES[classOf(p.ref)]}), z13 ${s13.toFixed(1)} (gap ${g13.toFixed(1)}), z14 ${s14.toFixed(1)} (gap ${g14.toFixed(1)})`,
      )
  }
  console.log(
    [
      '',
      `Points: ${points.length}. Fail at z13: ${fail13.length}. Fail at z14: ${fail14.length}.`,
      ...lines,
      '| Band (ICGC) | Points | Mean abs error z13 | z14 | Class below ICGC z13 | z14 |',
      ...BANDS.map(([b]) => {
        const r = rows[b]
        return r
          ? `| ${b} | ${r.n} | ${(r.e13 / r.n).toFixed(1)} | ${(r.e14 / r.n).toFixed(1)} | ${r.low13} | ${r.low14} |`
          : `| ${b} | 0 | | | | |`
      }),
      '',
    ].join('\n'),
  )

  // Size: the z14 children of a sample of z13 tiles that Mapterhorn covers with a 2 m source or
  // finer, against the built z13 tile.
  const attribution = parseAttribution(await (await fetch(ATTRIBUTION_URL)).json())
  const resolution = new Map(attribution.map((a) => [a.source, a.resolution]))
  const coverage = new PMTiles(COVERAGE_URL)
  const covTiles = new Map<
    string,
    Promise<Awaited<ReturnType<typeof parseCoverageTile>> | undefined>
  >()
  const finest = async (z: number, x: number, y: number) => {
    const cz = 11
    const cx = x >> (z - cz)
    const cy = y >> (z - cz)
    const key = `${cx}/${cy}`
    let t = covTiles.get(key)
    if (!t) {
      t = coverage
        .getZxy(cz, cx, cy)
        .then((got) => (got ? parseCoverageTile(new Uint8Array(got.data)) : undefined))
      covTiles.set(key, t)
    }
    const tile = await t
    if (!tile) return Number.POSITIVE_INFINITY
    const k = 2 ** (z - cz)
    const ids = sourcesAt(tile, (x + 0.5) / k - cx, (y + 0.5) / k - cy)
    return Math.min(...ids.map((id) => resolution.get(id) ?? Number.POSITIVE_INFINITY))
  }

  const sizes: { parent: number; children: number; ms: number }[] = []
  const seen = new Set<string>()
  const sample: { x: number; y: number }[] = []
  for (const p of points) {
    const { fx, fy } = fraction(p.lat, p.lon, 13)
    const t = { x: Math.floor(fx), y: Math.floor(fy) }
    if (seen.has(`${t.x}/${t.y}`)) continue
    seen.add(`${t.x}/${t.y}`)
    sample.push(t)
  }
  let fine = 0
  for (const t of sample) {
    if ((await finest(13, t.x, t.y)) > FINE_M) continue
    fine++
    const archive = new PMTiles(
      fileSource(join(SLOPE_DIR, `slope-6-${t.x >> 7}-${t.y >> 7}.pmtiles`)),
    )
    const built = await archive.getZxy(13, t.x, t.y)
    if (!built) continue
    const t0 = performance.now()
    let children = 0
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const cx = t.x * 2 + dx
      const cy = t.y * 2 + dy
      const { centre, sides } = await demWithSides(14, cx, cy)
      const classes = classTile(centre, sides, tileCellSize({ z: 14, x: cx, y: cy }))
      children += writeClassPng(classes, 512, 512).byteLength
    }
    sizes.push({
      parent: new Uint8Array(built.data).byteLength,
      children,
      ms: performance.now() - t0,
    })
    expect(readClassPng(new Uint8Array(built.data)).width).toBe(512)
  }
  const sum = (f: (s: (typeof sizes)[number]) => number) => sizes.reduce((a, s) => a + f(s), 0)
  console.log(
    [
      `Size sample: ${sample.length} z13 tiles, ${fine} with a source of ${FINE_M} m or finer, ${sizes.length} measured.`,
      `Parents ${sum((s) => s.parent)} bytes, z14 children ${sum((s) => s.children)} bytes, ratio ${(sum((s) => s.children) / sum((s) => s.parent)).toFixed(2)}.`,
      `Per tile ratios: ${sizes.map((s) => (s.children / s.parent).toFixed(1)).join(' ')}`,
      `CPU per z13 tile of children (4 tiles, DEM cached after the first read): ${(sum((s) => s.ms) / sizes.length).toFixed(0)} ms`,
    ].join('\n'),
  )

  // Estimate: bytes of the built z13 tiles whose centre has a 2 m or finer source, per archive,
  // times the measured ratio. Flat tiles are tiny and stay tiny, so this is an upper bound.
  const ratio = sum((s) => s.children) / sum((s) => s.parent)
  for (const name of ['6-31-23', '6-32-23']) {
    const [, ax, ay] = name.split('-').map(Number) as [number, number, number]
    const archive = new PMTiles(fileSource(join(SLOPE_DIR, `slope-${name}.pmtiles`)))
    let all = 0
    let fineBytes = 0
    let fineTiles = 0
    let tiles = 0
    for (let y = ay * 128; y < (ay + 1) * 128; y++)
      for (let x = ax * 128; x < (ax + 1) * 128; x++) {
        const got = await archive.getZxy(13, x, y)
        if (!got) continue
        const bytes = got.data.byteLength
        tiles++
        all += bytes
        if ((await finest(13, x, y)) <= FINE_M) {
          fineBytes += bytes
          fineTiles++
        }
      }
    console.log(
      `${name}: ${tiles} z13 tiles, ${all} bytes; ${fineTiles} tiles and ${fineBytes} bytes with a source of ${FINE_M} m or finer; z14 would add about ${Math.round((fineBytes * ratio) / 1e6)} MB (x${ratio.toFixed(2)}), ${fineTiles * 4} tiles`,
    )
  }
}, 900_000)
