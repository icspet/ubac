import { readFileSync, writeFileSync } from 'node:fs'
import { test } from 'vitest'
import { slopeClass } from '../../../packages/map-engine/src/slope/classify'
import { tileCentreLatitude } from '../../../packages/map-engine/src/slope/core'
import { lngLatToTilePixel } from '../../../packages/map-engine/src/slope/point'
import { metersPerPixel } from '../../../packages/map-engine/src/slope/slope'
import { hornSlope, icgcFileVersion } from './icgc'
import { openUbac } from './ubac'
import {
  FRANCE_LIDAR_LAYER,
  franceLidar,
  icgc,
  mdt05,
  type RefDem,
  type RefOpener,
  swissAlti3d,
} from './zc-refs'

/**
 * T011: which zoom should the slope be computed at? Ubac's own reading (`createPointReader`, the
 * app's code path) at z12 to z15 against references of the same origin and resolution as the
 * Mapterhorn source of each region, on points drawn at random inside mountain terrain.
 * Run with `pnpm validate:zc`. Set ZC_OUT to a file to also keep the raw points as JSON.
 */
const SEED = 20261217
const PER_REGION = Number(process.env.ZC_N ?? 80)
const ZOOMS = [12, 13, 14, 15]
/** Minimum spread of Ubac's z12 heights over a 300 m cross: the relief part of the mountain mask. */
const RELIEF = 100
const log = (s = '') => console.log(s)
const cls = (d: number) => slopeClass(d) ?? 0
const R = 6378137

interface RegionSpec {
  name: string
  /** Box to draw from: south, north, west, east. */
  box: [number, number, number, number]
  /** Minimum z12 elevation, metres: keeps the draw in the mountains. */
  minElevation: number
  ref: RefOpener
}

interface ZoomReading {
  z: number
  cell: number
  ubac: number
  ubacElevation: number
  /** Reference slope at the cell size of this zoom, heights averaged over each cell. */
  matched: number
  /** Same, heights sampled at the cell centres (no averaging). */
  matchedPoint: number
  /** Fixed 5 m and 15 m reference slopes centred on this zoom's Ubac pixel instead of the point. */
  fixed5Pixel: number
  fixed15Pixel: number
  /** Reference height at the centre of the Ubac pixel, for the elevation check. */
  refElevation: number
}

interface Sample {
  region: string
  lat: number
  lon: number
  source: string
  fixed5: number
  fixed15: number
  zooms: ZoomReading[]
}

/** Small seeded generator (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Mean height over a `size` square centred (dE, dN) from the point, from k x k sub-samples. */
function boxMean(ref: RefDem, dE: number, dN: number, size: number): number {
  const k = Math.max(2, Math.min(32, Math.ceil(size / Math.max(ref.native, 0.5))))
  let sum = 0
  for (let j = 0; j < k; j++) {
    for (let i = 0; i < k; i++) {
      sum += ref.height(dE + ((i + 0.5) / k - 0.5) * size, dN + ((j + 0.5) / k - 0.5) * size)
    }
  }
  return sum / (k * k)
}

/** Horn slope on a 3x3 grid of `cell` spacing centred on (dE, dN); heights averaged or sampled. */
function referenceSlope(ref: RefDem, dE: number, dN: number, cell: number, average: boolean) {
  const g: number[] = []
  for (const j of [1, 0, -1]) {
    for (const i of [-1, 0, 1]) {
      const e = dE + i * cell
      const n = dN + j * cell
      g.push(average ? boxMean(ref, e, n, cell) : ref.height(e, n))
    }
  }
  return g.every(Number.isFinite) ? hornSlope(g, cell) : Number.NaN
}

/** Centre of the DEM pixel that holds the point, and the pixel size Ubac uses for its slope. */
function pixel(lon: number, lat: number, z: number) {
  const at = lngLatToTilePixel(lon, lat, z)
  if (!at) throw new Error('outside Web Mercator')
  const n = 2 ** z
  const fx = (at.tile.x + (at.px + 0.5) / 512) / n
  const fy = (at.tile.y + (at.py + 0.5) / 512) / n
  const cLon = fx * 360 - 180
  const cLat = (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI
  return {
    dE: ((cLon - lon) * Math.PI * R * Math.cos((lat * Math.PI) / 180)) / 180,
    dN: ((cLat - lat) * Math.PI * R) / 180,
    cell: metersPerPixel(tileCentreLatitude(z, at.tile.y), z),
  }
}

const regional = (z: number, x: number, y: number) =>
  `https://download.mapterhorn.com/6-${x >> (z - 6)}-${y >> (z - 6)}.pmtiles`

interface Pair {
  ref: number
  got: number
}

const BANDS: [string, (s: number) => boolean][] = [
  ['<30', (s) => s < 30],
  ['30-35', (s) => s >= 30 && s < 35],
  ['35-40', (s) => s >= 35 && s < 40],
  ['40-45', (s) => s >= 40 && s < 45],
  ['45+', (s) => s >= 45],
]

const f1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1).replace('-', '-') : '-')
const sgn = (x: number) => (Number.isFinite(x) ? `${x >= 0 ? '+' : ''}${x.toFixed(1)}` : '-')
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1)
const p90 = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y)
  return s[Math.max(0, Math.ceil(0.9 * s.length) - 1)] ?? Number.NaN
}

function stats(pairs: Pair[]) {
  const d = pairs.map((p) => p.got - p.ref)
  const abs = d.map(Math.abs)
  const painted = pairs.filter((p) => p.ref >= 30)
  return {
    n: pairs.length,
    mae: mean(abs),
    bias: mean(d),
    p90: p90(abs),
    max: Math.max(0, ...abs),
    same: pairs.filter((p) => cls(p.got) === cls(p.ref)).length,
    lower: pairs.filter((p) => cls(p.got) < cls(p.ref)).length,
    nPainted: painted.length,
    samePainted: painted.filter((p) => cls(p.got) === cls(p.ref)).length,
    lowerPainted: painted.filter((p) => cls(p.got) < cls(p.ref)).length,
    maePainted: mean(painted.map((p) => Math.abs(p.got - p.ref))),
    biasPainted: mean(painted.map((p) => p.got - p.ref)),
  }
}

type Scale = 'matched' | 'matchedPoint' | 'fixed5' | 'fixed15' | 'fixed5Pixel' | 'fixed15Pixel'
const SCALE_NAME: Record<Scale, string> = {
  matched: 'matched scale (heights averaged per cell)',
  matchedPoint: 'matched scale (heights sampled at cell centres)',
  fixed5: 'fixed 5 m, centred on the point',
  fixed15: 'fixed 15 m, centred on the point',
  fixed5Pixel: 'fixed 5 m, centred on the Ubac pixel',
  fixed15Pixel: 'fixed 15 m, centred on the Ubac pixel',
}

function pairsFor(samples: Sample[], z: number, scale: Scale): Pair[] {
  return samples.flatMap((s) => {
    const r = s.zooms.find((x) => x.z === z)
    if (!r) return []
    const ref =
      scale === 'matched'
        ? r.matched
        : scale === 'matchedPoint'
          ? r.matchedPoint
          : scale === 'fixed5'
            ? s.fixed5
            : scale === 'fixed15'
              ? s.fixed15
              : scale === 'fixed5Pixel'
                ? r.fixed5Pixel
                : r.fixed15Pixel
    return [{ ref, got: r.ubac }]
  })
}

function summaryTable(groups: [string, Sample[]][], scale: Scale): string[] {
  const rows = [
    `Reference scale: ${SCALE_NAME[scale]}.`,
    '',
    '| Region | z | n | MAE | bias | P90 abs | max abs | same class | reads lower class | painted (ref 30+): n | MAE | bias | same class | reads lower |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const [name, samples] of groups) {
    for (const z of ZOOMS) {
      const s = stats(pairsFor(samples, z, scale))
      rows.push(
        `| ${name} | z${z} | ${s.n} | ${f1(s.mae)} | ${sgn(s.bias)} | ${f1(s.p90)} | ${f1(s.max)} | ${s.same}/${s.n} | ${s.lower}/${s.n} | ${s.nPainted} | ${f1(s.maePainted)} | ${sgn(s.biasPainted)} | ${s.samePainted}/${s.nPainted} | ${s.lowerPainted}/${s.nPainted} |`,
      )
    }
  }
  return rows
}

function bandTable(groups: [string, Sample[]][], scale: Scale): string[] {
  const rows = [
    `Reference scale: ${SCALE_NAME[scale]}. Each cell: MAE, bias, max abs (n).`,
    '',
    `| Region | Band | ${ZOOMS.map((z) => `z${z}`).join(' | ')} |`,
    `| --- | --- | ${ZOOMS.map(() => '---').join(' | ')} |`,
  ]
  for (const [name, samples] of groups) {
    for (const [band, inBand] of BANDS) {
      const cells = ZOOMS.map((z) => {
        const p = pairsFor(samples, z, scale).filter((x) => inBand(x.ref))
        if (p.length === 0) return '-'
        const s = stats(p)
        return `${f1(s.mae)}, ${sgn(s.bias)}, ${f1(s.max)} (${p.length})`
      })
      rows.push(`| ${name} | ${band} | ${cells.join(' | ')} |`)
    }
  }
  return rows
}

/** Does moving from zoom `a` to zoom `b` help? Paired by point, with a seeded bootstrap interval. */
/** Exact two-sided sign test on the discordant pairs. */
function signP(a: number, b: number): number {
  const n = a + b
  if (n === 0) return 1
  const k = Math.min(a, b)
  let tail = 0
  for (let i = 0; i <= k; i++) {
    let c = 1
    for (let j = 1; j <= i; j++) c = (c * (n - i + j)) / j
    tail += c
  }
  return Math.min(1, (2 * tail) / 2 ** n)
}

function pairedTable(groups: [string, Sample[]][], scale: Scale, a: number, b: number): string[] {
  const rows = [
    `Reference scale: ${SCALE_NAME[scale]}. Gain is positive when z${b} is closer to the reference than z${a}.`,
    '',
    `| Region | n | MAE z${a} | MAE z${b} | gain, 95% interval | painted n | reads lower: z${a} only | z${b} only | sign p | 45+ n | 45+ lower: z${a} only | z${b} only | sign p |`,
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ]
  for (const [name, samples] of groups) {
    const pa = pairsFor(samples, a, scale)
    const pb = pairsFor(samples, b, scale)
    const gain = pa.map(
      (p, i) => Math.abs(p.got - p.ref) - Math.abs((pb[i] as Pair).got - (pb[i] as Pair).ref),
    )
    const rand = rng(7)
    const boot = Array.from({ length: 2000 }, () => {
      let sum = 0
      for (let i = 0; i < gain.length; i++) sum += gain[Math.floor(rand() * gain.length)] ?? 0
      return sum / gain.length
    }).sort((x, y) => x - y)
    const onlyLower = (from: number) => {
      const set = pa.flatMap((p, i) => (p.ref >= from ? [[p, pb[i] as Pair] as const] : []))
      const lowerA = ([x]: readonly [Pair, Pair]) => cls(x.got) < cls(x.ref)
      const lowerB = ([, y]: readonly [Pair, Pair]) => cls(y.got) < cls(y.ref)
      return {
        n: set.length,
        onlyA: set.filter((q) => lowerA(q) && !lowerB(q)).length,
        onlyB: set.filter((q) => !lowerA(q) && lowerB(q)).length,
      }
    }
    const painted = onlyLower(30)
    const steep = onlyLower(45)
    rows.push(
      `| ${name} | ${gain.length} | ${f1(mean(pa.map((p) => Math.abs(p.got - p.ref))))} | ${f1(mean(pb.map((p) => Math.abs(p.got - p.ref))))} | ${sgn(mean(gain))} (${sgn(boot[49] ?? Number.NaN)} to ${sgn(boot[1949] ?? Number.NaN)}) | ${painted.n} | ${painted.onlyA} | ${painted.onlyB} | ${signP(painted.onlyA, painted.onlyB).toFixed(2)} | ${steep.n} | ${steep.onlyA} | ${steep.onlyB} | ${signP(steep.onlyA, steep.onlyB).toFixed(2)} |`,
    )
  }
  return rows
}

/** Share of points that read a lower class than the reference, per reference band, all regions. */
function lowerTable(all: Sample[], scale: Scale): string[] {
  const rows = [
    `Reference scale: ${SCALE_NAME[scale]}. Points where Ubac reads a lower class, of the points in the band.`,
    '',
    `| Band | ${ZOOMS.map((z) => `z${z}`).join(' | ')} |`,
    `| --- | ${ZOOMS.map(() => '---').join(' | ')} |`,
  ]
  for (const [band, inBand] of BANDS.slice(1)) {
    const cells = ZOOMS.map((z) => {
      const p = pairsFor(all, z, scale).filter((x) => inBand(x.ref))
      return `${p.filter((x) => cls(x.got) < cls(x.ref)).length}/${p.length}`
    })
    rows.push(`| ${band} | ${cells.join(' | ')} |`)
  }
  return rows
}

/** Regions whose reference has the resolution and origin of the Mapterhorn source. */
const GOOD = ['French Pyrenees', 'French Alps', 'Switzerland']

function report(all: Sample[]) {
  // ---- What was drawn
  log('\n## Sample\n')
  log('| Region | n | reference | <30 | 30-35 | 35-40 | 40-45 | 45+ | mean elevation (m) |')
  log('| --- | --- | --- | --- | --- | --- | --- | --- | --- |')
  const groups: [string, Sample[]][] = [...new Set(all.map((s) => s.region))].map((name) => [
    name,
    all.filter((s) => s.region === name),
  ])
  for (const [name, g] of [...groups, ['All', all] as [string, Sample[]]]) {
    const counts = BANDS.map(([, f]) => g.filter((s) => f(s.fixed5)).length)
    const sources = [...new Set(g.map((s) => s.source.replace(/ \(swissalti3d_[^)]*\)/, '')))]
    log(
      `| ${name} | ${g.length} | ${sources.join('; ')} | ${counts.join(' | ')} | ${Math.round(mean(g.map((s) => s.zooms[0]?.ubacElevation ?? 0)))} |`,
    )
  }
  log('\nBands use the fixed 5 m reference slope at the point.')

  // ---- Elevation agreement
  log('\n## Elevation, Ubac minus reference at the pixel centre (m)\n')
  log('| Region | z12 mean | z12 mean abs | z14 mean | z14 mean abs | z14 max abs |')
  log('| --- | --- | --- | --- | --- | --- |')
  for (const [name, g] of groups) {
    const d = (z: number) =>
      g.flatMap((s) => {
        const r = s.zooms.find((x) => x.z === z)
        return r ? [r.ubacElevation - r.refElevation] : []
      })
    const d12 = d(12)
    const d14 = d(14)
    log(
      `| ${name} | ${sgn(mean(d12))} | ${f1(mean(d12.map(Math.abs)))} | ${sgn(mean(d14))} | ${f1(mean(d14.map(Math.abs)))} | ${f1(Math.max(0, ...d14.map(Math.abs)))} |`,
    )
  }

  const good = all.filter((s) => GOOD.includes(s.region))
  const withAll: [string, Sample[]][] = [...groups, ['All', all], ['Good references', good]]
  for (const scale of [
    'matched',
    'fixed5',
    'matchedPoint',
    'fixed15',
    'fixed5Pixel',
    'fixed15Pixel',
  ] as Scale[]) {
    log(`\n## Summary per region and zoom\n`)
    log(summaryTable(withAll, scale).join('\n'))
  }
  for (const scale of ['matched', 'fixed5'] as Scale[]) {
    log(`\n## Error per slope band\n`)
    log(bandTable(withAll, scale).join('\n'))
  }
  for (const scale of ['fixed5', 'fixed15', 'fixed5Pixel', 'fixed15Pixel'] as Scale[]) {
    log('\n## Reads a lower class, by band\n')
    log(lowerTable(all, scale).join('\n'))
  }
  for (const [a, b] of [
    [12, 13],
    [13, 14],
  ] as const) {
    for (const scale of ['fixed5', 'fixed15', 'fixed5Pixel', 'fixed15Pixel'] as Scale[]) {
      log(`\n## Paired comparison z${a} to z${b}\n`)
      log(pairedTable(withAll, scale, a, b).join('\n'))
    }
  }
}

test.skipIf(!!process.env.ZC_IN)(
  'compute zoom Zc',
  async () => {
    const ubac = await openUbac()
    try {
      const swissItems = new Map<string, string>()
      const regions: RegionSpec[] = [
        {
          name: 'Catalonia',
          box: [42.28, 42.72, 0.75, 2.45],
          minElevation: 1700,
          ref: icgc(),
        },
        {
          name: 'Aragon',
          box: [42.4, 42.72, -0.35, 0.75],
          minElevation: 1900,
          ref: mdt05(),
        },
        {
          name: 'French Pyrenees',
          box: [42.75, 43.05, -0.7, 0.5],
          minElevation: 1700,
          ref: franceLidar(),
        },
        {
          name: 'French Alps',
          box: [44.8, 45.5, 6.0, 7.0],
          minElevation: 2000,
          ref: franceLidar(),
        },
        {
          name: 'Switzerland',
          box: [46.0, 46.7, 7.2, 8.6],
          minElevation: 2200,
          ref: swissAlti3d(swissItems),
        },
      ]
      const today = new Date().toISOString().slice(0, 10)
      log(`Run ${today}, seed ${SEED}, ${PER_REGION} points per region, zooms ${ZOOMS.join(', ')}.`)

      const all: Sample[] = []
      const rejects = new Map<string, Record<string, number>>()
      const archives = new Set<string>()
      for (const [ri, spec] of regions.entries()) {
        const rand = rng(SEED + ri * 1009)
        const rej: Record<string, number> = {}
        const bump = (k: string) => {
          rej[k] = (rej[k] ?? 0) + 1
        }
        const out: Sample[] = []
        let draws = 0
        while (out.length < PER_REGION && draws < 6000) {
          draws++
          const [s, n, w, e] = spec.box
          const lat = s + rand() * (n - s)
          const lon = w + rand() * (e - w)
          // Mountain mask, from Ubac's own z12 elevation: high enough, and not flat around.
          const centre = await ubac.read(lon, lat, 12)
          if (!centre || centre.elevation < spec.minElevation) {
            bump('below elevation floor or no tile')
            continue
          }
          const around = await Promise.all(
            [
              [150, 0],
              [-150, 0],
              [0, 150],
              [0, -150],
            ].map(([dE, dN]) =>
              ubac.read(
                lon + (dE ?? 0) / (111320 * Math.cos((lat * Math.PI) / 180)),
                lat + (dN ?? 0) / 111320,
                12,
              ),
            ),
          )
          const heights = [centre, ...around].map((r) => r?.elevation ?? Number.NaN)
          if (
            !heights.every(Number.isFinite) ||
            Math.max(...heights) - Math.min(...heights) < RELIEF
          ) {
            bump('relief under 100 m in 300 m')
            continue
          }
          let ref: RefDem
          try {
            ref = await spec.ref.open(lat, lon)
          } catch {
            bump('no reference data')
            continue
          }
          const fixed5 = referenceSlope(ref, 0, 0, 5, true)
          const fixed15 = referenceSlope(ref, 0, 0, 15, true)
          if (!Number.isFinite(fixed5) || !Number.isFinite(fixed15)) {
            bump('reference window incomplete')
            continue
          }
          const zooms: ZoomReading[] = []
          let missing = false
          for (const z of ZOOMS) {
            const u = await ubac.read(lon, lat, z)
            if (!u) {
              missing = true
              break
            }
            const at = lngLatToTilePixel(lon, lat, z)
            if (at && z > 12) archives.add(regional(z, at.tile.x, at.tile.y))
            const p = pixel(lon, lat, z)
            const matched = referenceSlope(ref, p.dE, p.dN, p.cell, true)
            const matchedPoint = referenceSlope(ref, p.dE, p.dN, p.cell, false)
            if (!Number.isFinite(matched) || !Number.isFinite(matchedPoint)) {
              missing = true
              break
            }
            zooms.push({
              z,
              fixed5Pixel: referenceSlope(ref, p.dE, p.dN, 5, true),
              fixed15Pixel: referenceSlope(ref, p.dE, p.dN, 15, true),
              cell: p.cell,
              ubac: u.slope,
              ubacElevation: u.elevation,
              matched,
              matchedPoint,
              refElevation: ref.height(p.dE, p.dN),
            })
          }
          if (missing) {
            bump('no Ubac tile or reference window incomplete')
            continue
          }
          out.push({ region: spec.name, lat, lon, source: ref.source, fixed5, fixed15, zooms })
        }
        rejects.set(spec.name, rej)
        log(
          `${spec.name}: ${out.length} points from ${draws} draws. Rejected: ${JSON.stringify(rej)}`,
        )
        all.push(...out)
      }
      if (process.env.ZC_OUT) writeFileSync(process.env.ZC_OUT, JSON.stringify(all, null, 1))

      // ---- Versions of what was read
      log('\n## Versions\n')
      for (const url of [
        'https://download.mapterhorn.com/planet.pmtiles',
        ...[...archives].sort(),
      ]) {
        const head = await fetch(url, { method: 'HEAD' })
        log(
          `${url}: ${head.headers.get('content-length')} bytes, last modified ${head.headers.get('last-modified')}, etag ${head.headers.get('etag')}`,
        )
      }
      log(`ICGC DTM last modified ${await icgcFileVersion()}`)
      log(`IGN WMS-R layer: ${FRANCE_LIDAR_LAYER}.`)
      log(`swissALTI3D items: ${JSON.stringify([...swissItems.keys()].sort())}`)

      report(all)
    } finally {
      await ubac.close()
    }
  },
  3_600_000,
)

test.skipIf(!process.env.ZC_IN)('report from saved points', () => {
  report(JSON.parse(readFileSync(process.env.ZC_IN ?? '', 'utf8')) as Sample[])
})
