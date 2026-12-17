import { fromUrl } from 'geotiff'
import { test } from 'vitest'
import { fromUtm31, hornSlope, ICGC_DTM_URL, toUtm31 } from './icgc'

/**
 * How the control points in `points.ts` were chosen. Scans a window of the ICGC 5 m DEM around
 * each massif centre (approximate coordinates) and prints candidates:
 * - smooth: within 300 m (60 cells) of the centre, per slope band, the cell closest to the band's middle (18, 32.5, 37.5, 42.5, 50
 *   degrees) with a low spread of slope over a 7x7 cell (35 m) window;
 * - rough: the two cells (at least 70 m apart) with the largest spread, among cells over 38 deg, within
 * 500 m (100 cells) of the centre.
 * Run: `pnpm validate:scan`. Needs network. Not part of the verdict.
 */
const MASSIFS: [string, number, number][] = [
  ['Pla de Beret', 42.7033, 0.9361],
  ['Pica d\u2019Estats', 42.6667, 1.3985],
  ['Pedraforca', 42.2403, 1.7039],
  ['Puigmal', 42.3836, 2.1169],
  ['Besiberri Sud', 42.6064, 0.8486],
  ['Tuc de Colomers', 42.6544, 0.9944],
  ['Montsent de Pallars', 42.67, 1.23],
  ['Comaloforno', 42.57, 0.83],
]
const BANDS: [number, number, number][] = [
  [0, 30, 18],
  [30, 35, 32.5],
  [35, 40, 37.5],
  [40, 45, 42.5],
  [45, 90, 50],
]

test('scan the ICGC 5 m DEM for control point candidates', async () => {
  const tiff = await fromUrl(ICGC_DTM_URL)
  const [x0, y0] = (await tiff.getImage()).getOrigin()
  const R = 100
  const W = 2 * R + 1
  for (const [name, lat, lon] of MASSIFS) {
    const { e, n } = toUtm31(lat, lon)
    const col = Math.floor((e - (x0 ?? 0)) / 5)
    const row = Math.floor(((y0 ?? 0) - n) / 5)
    const [band] = (await tiff.readRasters({
      window: [col - R - 5, row - R - 5, col + R + 6, row + R + 6],
      samples: [0],
    })) as unknown as [Float32Array]
    const w = W + 10
    const h = (x: number, y: number) => band?.[(y + 5) * w + x + 5] ?? Number.NaN
    const S: number[][] = []
    for (let y = 0; y < W; y++) {
      S.push([])
      for (let x = 0; x < W; x++) {
        S[y]?.push(
          hornSlope(
            [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => h(x + dx, y + dy))),
            5,
          ),
        )
      }
    }
    const cells: { x: number; y: number; s: number; sd: number }[] = []
    for (let y = 4; y < W - 4; y++) {
      for (let x = 4; x < W - 4; x++) {
        const v: number[] = []
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) v.push(S[y + dy]?.[x + dx] ?? 0)
        const m = v.reduce((a, b) => a + b, 0) / v.length
        const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length)
        cells.push({ x, y, s: S[y]?.[x] ?? 0, sd })
      }
    }
    const where = (c: { x: number; y: number }) =>
      fromUtm31(
        (x0 ?? 0) + (col - R + c.x + 0.5) * 5,
        (y0 ?? 0) - (row - R + c.y + 0.5) * 5,
        lat,
        lon,
      )
        .map((v) => v.toFixed(5))
        .join(', ')
    console.log(`## ${name}`)
    for (const [lo, hi, mid] of BANDS) {
      const best = cells
        .filter((c) => Math.abs(c.x - R) <= 60 && Math.abs(c.y - R) <= 60 && c.s >= lo && c.s < hi)
        .sort((a, b) => Math.abs(a.s - mid) + a.sd - (Math.abs(b.s - mid) + b.sd))[0]
      if (best)
        console.log(
          `smooth ${lo}-${hi}: slope ${best.s.toFixed(1)} sd ${best.sd.toFixed(1)} at ${where(best)}`,
        )
    }
    const picked: typeof cells = []
    for (const c of cells.filter((c) => c.s >= 38).sort((a, b) => b.sd - a.sd)) {
      if (picked.every((p) => Math.hypot(p.x - c.x, p.y - c.y) > 14)) picked.push(c)
      if (picked.length === 2) break
    }
    for (const c of picked)
      console.log(`rough: slope ${c.s.toFixed(1)} sd ${c.sd.toFixed(1)} at ${where(c)}`)
  }
})
