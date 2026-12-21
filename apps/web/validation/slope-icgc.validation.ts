import { homedir } from 'node:os'
import { join } from 'node:path'
import { PMTiles } from 'pmtiles'
import { expect, test } from 'vitest'
import { fileSource } from '../../../packages/slope-build/src/fixture'
import { readClassPng } from '../../../packages/slope-build/src/png'
import { candidatePoints, MASSIFS, POINTS_PER_MASSIF, RADIUS_M, SEED } from './class-points'
import { CLASS_NAMES, classOf, distanceToClass, TOLERANCE_DEGREES } from './class-tile-tolerance'
import { ICGC_DTM_URL, icgcFileVersion, openIcgc } from './icgc'
import { POINTS } from './points'

/**
 * T018 and card #128: SC-002 on the precomputed class tiles (z13, built by `pnpm slope:build`). For each point
 * the class of the z13 pixel under it is compared with the Horn slope on the ICGC 5 m model
 * computed with the same 21 m window (the z13 pixel grid), with the 3 degree tolerance of SC-002 applied to the class (see
 * `class-tile-tolerance.ts`). The five control points of T010 plus at least 40 points drawn at
 * random around eight massifs, none picked by looking at a class (`class-points.ts`).
 *
 * Needs the built archives in UBAC_SLOPE_DIR (default ~/ubac-data/slope) and network for the ICGC.
 */
const SLOPE_DIR = process.env.UBAC_SLOPE_DIR ?? join(homedir(), 'ubac-data', 'slope')
const ZOOM = 13

function tileOf(lat: number, lon: number) {
  const n = 2 ** ZOOM
  const fx = ((lon + 180) / 360) * n
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n
  return { x: Math.floor(fx), y: Math.floor(fy), fx: fx - Math.floor(fx), fy: fy - Math.floor(fy) }
}

test('class tiles against the ICGC 5 m model', async () => {
  const sources = new Map<string, ReturnType<typeof fileSource>>()
  const archives = new Map<string, PMTiles>()
  const archiveFor = (x: number, y: number) => {
    const name = `slope-6-${x >> (ZOOM - 6)}-${y >> (ZOOM - 6)}.pmtiles`
    let archive = archives.get(name)
    if (!archive) {
      const source = fileSource(join(SLOPE_DIR, name))
      sources.set(name, source)
      archive = new PMTiles(source)
      archives.set(name, archive)
    }
    return archive
  }

  try {
    const readIcgc = await openIcgc()
    type Reading = Awaited<ReturnType<typeof readIcgc>>
    const readOrNull = async (lat: number, lon: number): Promise<Reading | null> => {
      try {
        return await readIcgc(lat, lon)
      } catch (error) {
        // Only "no cell here" is a skip: it says nothing about a class. Any other failure stops.
        if (error instanceof Error && error.message.startsWith('ICGC has no data')) return null
        throw error
      }
    }
    const all: { name: string; lat: number; lon: number; group: string; icgc: Reading }[] = []
    for (const p of POINTS) {
      const icgc = await readOrNull(p.lat, p.lon)
      if (!icgc) throw new Error(`ICGC has no data at the control point ${p.name}`)
      all.push({ ...p, group: 'control', icgc })
    }
    let skipped = 0
    for (const candidates of candidatePoints()) {
      let kept = 0
      for (const p of candidates) {
        if (kept === POINTS_PER_MASSIF) break
        const icgc = await readOrNull(p.lat, p.lon)
        if (!icgc) {
          skipped++
          continue
        }
        all.push({ ...p, group: 'random', icgc })
        kept++
      }
      if (kept < POINTS_PER_MASSIF)
        throw new Error(`Only ${kept} points with ICGC data near ${candidates[0]?.name}`)
    }
    const extra = all.filter((p) => p.group === 'random')
    expect(extra.length, 'extra points').toBeGreaterThanOrEqual(40)

    const rows: string[] = []
    const failures: string[] = []
    // Every point whose tile class is below the reference class, margin or not (constitution I).
    const below: string[] = []
    // The comparison used until card #128 (15 m window on 5 m cells), kept to show the difference.
    const below15: string[] = []
    const failures15: string[] = []
    // The reference change moves two things, window and position. Count each combination.
    const split = [
      ['15 m at the point', 'slope5m'],
      ['21 m at the point', 'slopeZ13AtPoint'],
      ['15 m at the pixel centre', 'slope5mAtPixel'],
      ['21 m at the pixel centre', 'slopeZ13'],
    ] as const
    const counts = split.map(() => ({ outside: 0, below: 0 }))
    const montsent: string[] = []
    const stats = { exact: 0, within: 0, lower: 0, higher: 0 }
    const worst = { control: 0, random: 0 }
    for (const p of all) {
      const { x, y, fx, fy } = tileOf(p.lat, p.lon)
      const tile = await archiveFor(x, y).getZxy(ZOOM, x, y)
      if (!tile)
        throw new Error(`No class tile ${ZOOM}/${x}/${y} for ${p.name} (${p.lat}, ${p.lon})`)
      const { indices, width, height } = readClassPng(new Uint8Array(tile.data))
      const px = Math.min(width - 1, Math.floor(fx * width))
      const py = Math.min(height - 1, Math.floor(fy * height))
      const tileClass = indices[py * width + px] as number
      const { icgc } = p
      const refClass = classOf(icgc.slopeZ13)
      const gap = distanceToClass(icgc.slopeZ13, tileClass)
      const ok = gap < TOLERANCE_DEGREES
      if (gap === 0) stats.exact++
      if (ok) stats.within++
      else failures.push(`${p.name} ${p.lat}, ${p.lon}`)
      const label = `${p.name} ${p.lat}, ${p.lon}`
      split.forEach(([, field], i) => {
        const c = counts[i] as (typeof counts)[number]
        if (distanceToClass(icgc[field], tileClass) >= TOLERANCE_DEGREES) c.outside++
        if (tileClass < classOf(icgc[field])) c.below++
      })
      if (p.lat === 42.67568)
        montsent.push(...split.map(([name, field]) => `${name} ${icgc[field].toFixed(1)}`))
      const gap15 = distanceToClass(icgc.slope5m, tileClass)
      if (gap15 >= TOLERANCE_DEGREES) failures15.push(label)
      if (tileClass < classOf(icgc.slope5m)) below15.push(label)
      if (tileClass < refClass) {
        stats.lower++
        below.push(
          `${label} (21 m ${icgc.slopeZ13.toFixed(1)}, class ${CLASS_NAMES[refClass]}; tile ${CLASS_NAMES[tileClass]})`,
        )
      }
      if (tileClass > refClass) stats.higher++
      worst[p.group as 'control' | 'random'] = Math.max(worst[p.group as 'control' | 'random'], gap)
      rows.push(
        `| ${p.group} | ${p.name} | ${p.lat.toFixed(5)}, ${p.lon.toFixed(5)} | ${icgc.slope5m.toFixed(1)} | ${icgc.slopeZ13.toFixed(1)} | ` +
          `${CLASS_NAMES[refClass]} | ${CLASS_NAMES[tileClass]} | ${gap.toFixed(1)} | ${ok ? 'yes' : '**no**'} | ${gap15.toFixed(1)} |`,
      )
    }

    const total = all.length
    const lines = [
      '',
      `Class tiles: ${SLOPE_DIR}, z${ZOOM}. ICGC: ${ICGC_DTM_URL} (last modified ${await icgcFileVersion()}), reference = Horn on the ICGC surface sampled on the z13 pixel grid (21 m window), 3 degree margin.`,
      `Random points: seed ${SEED}, ${POINTS_PER_MASSIF} per massif in a ${RADIUS_M} m disc around ${MASSIFS.length} massifs.`,
      '',
      '| Group | Point | Lat, lon | ICGC 15 m window (deg) | ICGC 21 m window (deg) | Class ICGC | Class tile | Degrees outside tile class | Within 3 deg | Outside with the old 15 m window |',
      '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
      ...rows,
      '',
      `Points: ${total} (${POINTS.length} control, ${extra.length} random; ${skipped} candidates skipped for lack of an ICGC cell).`,
      `Exact class match: ${stats.exact} of ${total}. Within ${TOLERANCE_DEGREES} deg of the tile class: ${stats.within} of ${total}.`,
      `Tile class below the ICGC class: ${stats.lower}. Above: ${stats.higher}.`,
      `Largest distance to the tile class: control ${worst.control.toFixed(1)} deg, random ${worst.random.toFixed(1)} deg.`,
      failures.length ? `Failing points: ${failures.join('; ')}.` : 'Failing points: none.',
      `Tile class below the 21 m window class: ${below.join('; ') || 'none'}.`,
      `Old 15 m window comparison: failing ${failures15.length} (${failures15.join('; ') || 'none'}); tile class below ${below15.length} (${below15.join('; ') || 'none'}).`,
      '| ICGC reference | Outside 3 deg | Tile below ICGC |',
      ...split.map(([name], i) => `| ${name} | ${counts[i]?.outside} | ${counts[i]?.below} |`),
      `Montsent de Pallars: ${montsent.join(', ')}.`,
      failures.length === 0 ? 'SC-002: PASS' : 'SC-002: FAIL',
      '',
    ]
    console.log(lines.join('\n'))
    // T010 (#9) closes only when this passes.
    expect(failures, 'points more than 3 degrees from the class tile').toEqual([])
  } finally {
    for (const source of sources.values()) source.close()
  }
})
