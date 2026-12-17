import { test } from 'vitest'
import { slopeClass } from '../../../packages/map-engine/src/slope/classify'
import { tileCentreLatitude } from '../../../packages/map-engine/src/slope/core'
import { lngLatToTilePixel } from '../../../packages/map-engine/src/slope/point'
import { metersPerPixel, slopeDegrees } from '../../../packages/map-engine/src/slope/slope'
import { hornSlope, icgcFileVersion, openIcgc, toUtm31 } from './icgc'
import { type ControlPoint, POINTS, REGIONS, ROUGH, SUPPLEMENTARY } from './points'
import { openIcgcWindow, type RefReader, readFrance, readSpain, readSwitzerland } from './refs'
import { openUbac } from './ubac'

const log = (s = '') => console.log(s)
const cls = (d: number) => slopeClass(d) ?? 0
const BANDS: [string, (s: number) => boolean][] = [
  ['<30', (s) => s < 30],
  ['30-35', (s) => s >= 30 && s < 35],
  ['35-40', (s) => s >= 35 && s < 40],
  ['40-45', (s) => s >= 40 && s < 45],
  ['45+', (s) => s >= 45],
]

interface Pair {
  ref: number
  got: number
}

/** Stats of got minus ref, per ICGC slope band, as markdown rows. */
function table(title: string, pairs: Pair[]): string[] {
  const rows = [
    `| ${title} | n | mean diff | mean abs | max abs | within 3 deg | same class | read lower class |`,
  ]
  rows.push('| --- | --- | --- | --- | --- | --- | --- | --- |')
  const groups: [string, Pair[]][] = [
    ...BANDS.map(([n, f]) => [n, pairs.filter((p) => f(p.ref))] as [string, Pair[]]),
    ['30+ (painted)', pairs.filter((p) => p.ref >= 30)],
    ['all', pairs],
  ]
  for (const [name, g] of groups) {
    if (g.length === 0) continue
    const d = g.map((p) => p.got - p.ref)
    const mean = d.reduce((a, b) => a + b, 0) / g.length
    const abs = d.map(Math.abs)
    rows.push(
      `| ${name} | ${g.length} | ${mean >= 0 ? '+' : ''}${mean.toFixed(1)} | ${(abs.reduce((a, b) => a + b, 0) / g.length).toFixed(1)} | ${Math.max(...abs).toFixed(1)} | ${g.filter((p) => Math.abs(p.got - p.ref) < 3).length}/${g.length} | ${g.filter((p) => cls(p.got) === cls(p.ref)).length}/${g.length} | ${g.filter((p) => cls(p.got) < cls(p.ref)).length} |`,
    )
  }
  return rows
}

function pixelCentre(lon: number, lat: number, zoom: number) {
  const at = lngLatToTilePixel(lon, lat, zoom)
  if (!at) throw new Error('outside Web Mercator')
  const n = 2 ** zoom
  const fx = (at.tile.x + (at.px + 0.5) / 512) / n
  const fy = (at.tile.y + (at.py + 0.5) / 512) / n
  return {
    lon: fx * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI,
    cell: metersPerPixel(tileCentreLatitude(zoom, at.tile.y), zoom),
  }
}

test('hires spike', async () => {
  const ubac = await openUbac()
  try {
    const icgc = await openIcgc()
    const win = await openIcgcWindow()
    // Versions of what is read, since the services change without notice.
    for (const url of [
      'https://download.mapterhorn.com/planet.pmtiles',
      'https://download.mapterhorn.com/6-32-23.pmtiles',
      'https://download.mapterhorn.com/6-33-22.pmtiles',
      'https://download.mapterhorn.com/6-35-14.pmtiles',
    ]) {
      const head = await fetch(url, { method: 'HEAD' })
      log(
        `${url}: ${head.headers.get('content-length')} bytes, last modified ${head.headers.get('last-modified')}, etag ${head.headers.get('etag')}`,
      )
    }
    log(
      `ICGC DTM last modified ${await icgcFileVersion()}; IGN, IDEE and swisstopo services are live, queried ${new Date().toISOString().slice(0, 10)}`,
    )
    const ZOOMS = [12, 13, 14, 15]
    const CAT_ZOOMS = [12, 13, 14, 15, 16]

    // ---- A. Catalonia
    const sets: [string, ControlPoint[]][] = [
      ['smooth (5 control + 20 extra)', [...POINTS, ...SUPPLEMENTARY]],
      ['rough (16)', ROUGH],
    ]
    for (const [setName, pts] of sets) {
      log(`\n## Catalonia, ${setName}: Ubac reading vs ICGC 5 m Horn\n`)
      const refs = await Promise.all(pts.map((p) => icgc(p.lat, p.lon)))
      const perZoom = new Map<string, Pair[]>()
      const missing = new Map<number, number>()
      for (const z of CAT_ZOOMS) {
        for (const [i, p] of pts.entries()) {
          const r = refs[i]
          if (!r) continue
          const u = await ubac.read(p.lon, p.lat, z)
          if (!u) {
            missing.set(z, (missing.get(z) ?? 0) + 1)
            continue
          }
          const k = `Mapterhorn z${z}`
          perZoom.set(k, [...(perZoom.get(k) ?? []), { ref: r.slope5m, got: u.slope }])
        }
      }
      // Resampled ICGC at the pixel size of z12 to z14 (Web Mercator, 512 px).
      for (const z of [12, 13, 14]) {
        for (const [i, p] of pts.entries()) {
          const r = refs[i]
          if (!r) continue
          const c = pixelCentre(p.lon, p.lat, z)
          const half = Math.ceil((1.5 * c.cell) / 5) + 4
          const w = await win(c.lat, c.lon, half)
          const mid = toUtm31(c.lat, c.lon)
          const g = [1, 0, -1].flatMap((dn) =>
            [-1, 0, 1].map((de) => w.sample(mid.e + de * c.cell, mid.n + dn * c.cell)),
          )
          // Point sampling (bilinear) at the pixel spacing, not an average over the pixel area.
          const k = `ICGC 5 m resampled to z${z}`
          perZoom.set(k, [...(perZoom.get(k) ?? []), { ref: r.slope5m, got: hornSlope(g, c.cell) }])
        }
      }
      for (const [k, v] of perZoom) {
        log(table(k, v).join('\n'))
        log()
      }
      log(`No Ubac tile: ${JSON.stringify([...missing])}`)
    }

    // ---- B. Other regions
    for (const region of REGIONS) {
      log(`\n## ${region.name}\n`)
      const readRef: RefReader | undefined =
        region.ref === 'spain'
          ? readSpain
          : region.ref === 'france'
            ? readFrance
            : region.ref === 'switzerland'
              ? readSwitzerland
              : undefined
      const perZoom = new Map<number, Pair[]>()
      const elev: number[] = []
      let noTile = 0
      let refErrors = 0
      for (const [, lat0, lon0] of region.summits) {
        for (const dn of [-150, 0, 150]) {
          for (const de of [-150, 0, 150]) {
            const lat = lat0 + dn / 111320
            const lon = lon0 + de / (111320 * Math.cos((lat0 * Math.PI) / 180))
            let ref: { slope5m: number; elevation: number } | undefined
            if (readRef) {
              try {
                ref = await readRef(lat, lon)
              } catch {
                refErrors++
                continue
              }
            }
            for (const z of ZOOMS) {
              const u = await ubac.read(lon, lat, z)
              if (!u) {
                if (z === 13) noTile++
                continue
              }
              if (ref) {
                perZoom.set(z, [...(perZoom.get(z) ?? []), { ref: ref.slope5m, got: u.slope }])
                if (z === 14) elev.push(u.elevation - ref.elevation)
              } else {
                // No independent reference: compare with the z12 reading of the same point.
                const base = await ubac.read(lon, lat, 12)
                if (base)
                  perZoom.set(z, [...(perZoom.get(z) ?? []), { ref: base.slope, got: u.slope }])
              }
            }
          }
        }
      }
      log(
        readRef
          ? `Reference: ${region.ref}. Points without reference: ${refErrors}. Cells without a z13 tile: ${noTile}. Elevation diff at z14, mean ${(elev.reduce((a, b) => a + b, 0) / (elev.length || 1)).toFixed(1)} m, max abs ${Math.max(0, ...elev.map(Math.abs)).toFixed(1)} m.`
          : `No independent reference. "ref" below is the z12 reading. Cells without a z13 tile: ${noTile}.`,
      )
      log()
      for (const z of ZOOMS) {
        const v = perZoom.get(z)
        if (v) log(`${table(`z${z}`, v).join('\n')}\n`)
      }
    }

    // ---- D. Zoomed-out views on ICGC 5 m
    log('\n## Zoomed-out views (ICGC 5 m, 4 km windows)\n')
    log(
      '| Window | View zoom | Block (m) | Class 45 cells (5 m) | A: share shown as 45 | A: painted 45 area / true | A: blocks with a 45 cell shown lower | B: share shown as 45 | B: painted 45 area / true | Class 30+ share shown, A | Class 30+ painted/true, A | Class 30+ painted/true, B |',
    )
    log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |')
    const windows: [string, number, number][] = [
      ['Pica d\u2019Estats', 42.6667, 1.3985],
      ['Pedraforca', 42.2403, 1.7039],
      ['Besiberri Sud', 42.6064, 0.8486],
    ]
    for (const [name, lat, lon] of windows) {
      const half = 400
      const w = await win(lat, lon, half)
      const size = w.size
      const band = w.band
      const h = (x: number, y: number) => band[y * size + x] as number
      const S = new Float32Array(size * size)
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          S[y * size + x] = hornSlope(
            [
              h(x - 1, y - 1),
              h(x, y - 1),
              h(x + 1, y - 1),
              h(x - 1, y),
              h(x, y),
              h(x + 1, y),
              h(x - 1, y + 1),
              h(x, y + 1),
              h(x + 1, y + 1),
            ],
            5,
          )
        }
      }
      for (const z of [10, 11, 12]) {
        const b = Math.round(metersPerPixel(lat, z) / 5)
        const nb = Math.floor((size - 2) / b)
        // Modelled on ICGC 5 m, not on Mapterhorn's z10 to z12 tiles: block mean of the heights, then
        // the engine's slopeDegrees on the coarse grid.
        const coarse = new Float32Array(nb * nb)
        for (let by = 0; by < nb; by++) {
          for (let bx = 0; bx < nb; bx++) {
            let sum = 0
            for (let y = 0; y < b; y++)
              for (let x = 0; x < b; x++) sum += h(1 + bx * b + x, 1 + by * b + y)
            coarse[by * nb + bx] = sum / (b * b)
          }
        }
        const A = slopeDegrees(coarse, nb, nb, b * 5)
        for (const [label, thr] of [
          ['45', 45],
          ['30', 30],
        ] as const) {
          void label
          void thr
        }
        const agg = (thr: number) => {
          let trueCells = 0
          let aCells = 0
          let aPaintBlocks = 0
          let bPaintBlocks = 0
          let blocksWith = 0
          let blocksWithHiddenA = 0
          for (let by = 0; by < nb; by++) {
            for (let bx = 0; bx < nb; bx++) {
              let max = 0
              let cnt = 0
              for (let y = 0; y < b; y++) {
                for (let x = 0; x < b; x++) {
                  const s = S[(1 + by * b + y) * size + 1 + bx * b + x] as number
                  if (s >= thr) cnt++
                  if (s > max) max = s
                }
              }
              trueCells += cnt
              const shownA = (A[by * nb + bx] as number) >= thr
              const shownB = max >= thr
              if (shownA) aPaintBlocks++
              if (shownB) bPaintBlocks++
              if (cnt > 0) {
                blocksWith++
                if (!shownA) blocksWithHiddenA++
                if (shownA) aCells += cnt
              }
            }
          }
          return {
            trueCells,
            aCells,
            aPaintBlocks,
            bPaintBlocks,
            blocksWith,
            blocksWithHiddenA,
            blockCells: b * b,
          }
        }
        const a45 = agg(45)
        const a30 = agg(30)
        const pct = (x: number) => `${(100 * x).toFixed(0)}%`
        log(
          `| ${name} | z${z} | ${b * 5} | ${a45.trueCells} | ${pct(a45.aCells / a45.trueCells)} | ${((a45.aPaintBlocks * a45.blockCells) / a45.trueCells).toFixed(2)} | ${pct(a45.blocksWithHiddenA / a45.blocksWith)} | 100% | ${((a45.bPaintBlocks * a45.blockCells) / a45.trueCells).toFixed(2)} | ${pct(a30.aCells / a30.trueCells)} | ${((a30.aPaintBlocks * a30.blockCells) / a30.trueCells).toFixed(2)} | ${((a30.bPaintBlocks * a30.blockCells) / a30.trueCells).toFixed(2)} |`,
        )
      }
    }

    // ---- E. Cost per tile
    log('\n## Tile cost (3x3 tiles around Pica d\u2019Estats and around the Matterhorn)\n')
    log('| Area | Zoom | Tiles | Mean bytes | Mean decode in Chromium (ms) |')
    log('| --- | --- | --- | --- | --- |')
    for (const [area, lat, lon] of [
      ['Pica d\u2019Estats', 42.6667, 1.3985],
      ['Matterhorn', 45.9763, 7.6586],
    ] as const) {
      for (const z of [10, 12, 13, 14, 15, 16]) {
        const at = lngLatToTilePixel(lon, lat, z)
        if (!at) continue
        let n = 0
        let total = 0
        let ms = 0
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const t = await ubac.getTile({ z, x: at.tile.x + dx, y: at.tile.y + dy })
            if (!t) continue
            n++
            total += t.byteLength
            ms += await ubac.decodeTimed(t)
          }
        }
        log(
          `| ${area} | z${z} | ${n} | ${n ? Math.round(total / n) : 0} | ${n ? (ms / n).toFixed(1) : '-'} |`,
        )
      }
    }
    const padded = new Float32Array(514 * 514).map(
      (_, i) => Math.sin(i / 97) * 40 + (i % 514) * 0.3,
    )
    const { slopeDegreesPadded } = await import('../../../packages/map-engine/src/slope/slope')
    const times: number[] = []
    for (let i = 0; i < 15; i++) {
      const t0 = performance.now()
      slopeDegreesPadded(padded, 512, 512, 7)
      times.push(performance.now() - t0)
    }
    times.sort((a, b) => a - b)
    log(
      `\nslopeDegreesPadded 512x512 in Node: median ${times[7]?.toFixed(1)} ms (does not depend on zoom).`,
    )
  } finally {
    await ubac.close()
  }
})
