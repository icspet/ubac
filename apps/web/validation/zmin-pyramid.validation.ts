import { statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import {
  type BlockLevel,
  localArchive,
  measureBlock,
  overpaint,
} from '../../../packages/slope-build/src/overpaint'
import {
  BASE_ZOOM,
  PYRAMID_ZOOM,
  tileXOfLon,
  tileYOfLat,
} from '../../../packages/slope-build/src/regions'

/**
 * T026: overpaint and size of the class pyramid, read from the built archives in UBAC_SLOPE_DIR
 * (default ~/ubac-data/slope; needs both regions built). Run with `pnpm validate:zmin-pyramid`.
 * ZMIN_PYRAMID_OUT keeps the raw results as JSON.
 *
 * Overpaint of a class at a level: the area painted at that class or steeper, over the same
 * area at z13. Each level pixel shows the steepest of the z13 pixels under it, so the ratio is
 * 1 or more. z7 and z6 are not in the archives: they are reduced here from the z8 block with
 * the build's `reduceTile`, to show what a lower Zp would paint.
 */
const dir = process.env.UBAC_SLOPE_DIR || join(homedir(), 'ubac-data', 'slope')
const BASE = BASE_ZOOM
const ZP = PYRAMID_ZOOM
const LOWEST = 6
const CLASSES = ['30+', '35+', '40+', '45+']

/** One z8 block per summit; each is a whole z8 tile of a built archive. */
const BLOCKS = [
  { region: 'Pyrenees', name: 'Aneto', lat: 42.6325, lon: 0.6564 },
  { region: 'Pyrenees', name: 'Pic du Midi d Ossau', lat: 42.8506, lon: -0.4383 },
  { region: 'Alps', name: 'Mont Blanc', lat: 45.8326, lon: 6.8652 },
  { region: 'Alps', name: 'Matterhorn', lat: 45.9766, lon: 7.6586 },
]

const ARCHIVES = ['6-31-23', '6-32-23', '6-32-22', '6-33-22', '6-33-23', '6-34-22', '6-34-23']

const archiveFile = (name: string) => join(dir, `slope-${name}.pmtiles`)
const pct = (r: number | null) => (r === null ? '-' : `${r.toFixed(2)}x`)
const kb = (b: number | null) => (b === null ? '-' : `${(b / 1024).toFixed(0)} KB`)
const mb = (b: number) => `${(b / 1024 / 1024).toFixed(1)} MB`

function table(levels: BlockLevel[]) {
  const base = levels.find((l) => l.zoom === BASE) as BlockLevel
  const total = base.counts.reduce((a, b) => a + b, 0)
  const lines = [
    `z13 share: ${base.counts
      .slice(1)
      .map((_, i) => {
        const steep = base.counts.slice(i + 1).reduce((a, b) => a + b, 0)
        return `${CLASSES[i]} ${((100 * steep) / total).toFixed(2)}%`
      })
      .join(', ')}`,
    `zoom | ${CLASSES.join(' | ')} | tiles | bytes`,
  ]
  for (const l of levels) {
    const r = overpaint(l.counts, l.zoom, base.counts, BASE)
    lines.push(
      `z${l.zoom}${l.stored ? '' : '*'} | ${r.map(pct).join(' | ')} | ${l.tiles} | ${kb(l.bytes)}`,
    )
  }
  return lines.join('\n')
}

test('overpaint and size per level, on z8 blocks of the Pyrenees and the Alps', async () => {
  const out: Record<string, unknown> = {}
  for (const b of BLOCKS) {
    const block = {
      z: ZP,
      x: Math.floor(tileXOfLon(b.lon, ZP)),
      y: Math.floor(tileYOfLat(b.lat, ZP)),
    }
    const name = `6-${block.x >> 2}-${block.y >> 2}`
    const archive = localArchive(archiveFile(name))
    const t0 = performance.now()
    const levels = await measureBlock(archive.read, block, { baseZoom: BASE, lowest: LOWEST })
    archive.close()
    const base = levels[0] as BlockLevel
    // Every z13 tile of a z8 block is built (the boxes are snapped to the z8 grid).
    expect(base.tiles).toBe(1024)
    for (const l of levels) {
      for (const r of overpaint(l.counts, l.zoom, base.counts, BASE))
        if (r !== null) expect(r).toBeGreaterThanOrEqual(1)
    }
    console.log(
      `\n${b.region}, ${b.name}: block 8/${block.x}/${block.y} of slope-${name}.pmtiles ` +
        `(${((performance.now() - t0) / 1000).toFixed(1)} s; * = reduced here, not in the archive)\n` +
        table(levels),
    )
    out[b.name] = { region: b.region, block, archive: name, levels }
  }
  if (process.env.ZMIN_PYRAMID_OUT) {
    writeFileSync(process.env.ZMIN_PYRAMID_OUT, JSON.stringify(out, null, 1))
  }
}, 600_000)

test('overpaint and size per level, over every z8 block of each built archive', async () => {
  const out: Record<string, unknown> = {}
  const lines = [
    `archive | file | ${[13, 12, 11, 10, 9, 8].map((z) => `z${z}`).join(' | ')} | z8+z9 share`,
  ]
  const ratios: string[] = [`archive | zoom | ${CLASSES.join(' | ')}`]
  for (const name of ARCHIVES) {
    const [, ax, ay] = name.split('-').map(Number) as [number, number, number]
    const archive = localArchive(archiveFile(name))
    const sum = new Map<number, { counts: number[]; bytes: number; tiles: number }>()
    for (let by = 0; by < 4; by++) {
      for (let bx = 0; bx < 4; bx++) {
        const block = { z: ZP, x: ax * 4 + bx, y: ay * 4 + by }
        // A z8 block outside the region boxes is not built at all.
        if ((await archive.read(ZP, block.x, block.y)) === undefined) continue
        const levels = await measureBlock(archive.read, block, { baseZoom: BASE, lowest: ZP })
        for (const l of levels) {
          const s = sum.get(l.zoom) ?? { counts: [0, 0, 0, 0, 0], bytes: 0, tiles: 0 }
          for (let k = 0; k < 5; k++)
            s.counts[k] = (s.counts[k] as number) + (l.counts[k] as number)
          s.bytes += l.bytes ?? 0
          s.tiles += l.tiles
          sum.set(l.zoom, s)
        }
      }
    }
    archive.close()
    const file = statSync(archiveFile(name)).size
    const bytes = (z: number) => sum.get(z)?.bytes ?? 0
    lines.push(
      `${name} | ${mb(file)} | ${[13, 12, 11, 10, 9, 8].map((z) => mb(bytes(z))).join(' | ')} | ` +
        `${((100 * (bytes(8) + bytes(9))) / file).toFixed(2)}%`,
    )
    const base = sum.get(BASE)?.counts as number[]
    for (let z = 12; z >= ZP; z--) {
      const r = overpaint(sum.get(z)?.counts as number[], z, base, BASE)
      ratios.push(`${name} | z${z} | ${r.map(pct).join(' | ')}`)
    }
    out[name] = { file, levels: Object.fromEntries(sum) }
  }
  console.log(
    `\nBytes per level\n${lines.join('\n')}\n\nOverpaint per archive\n${ratios.join('\n')}`,
  )
  if (process.env.ZMIN_PYRAMID_OUT) {
    writeFileSync(
      process.env.ZMIN_PYRAMID_OUT.replace(/\.json$/, '-archives.json'),
      JSON.stringify(out, null, 1),
    )
  }
}, 3_600_000)
