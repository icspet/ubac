import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { readManifest } from '../../../packages/slope-build/src/manifest'
import { baseTilesOf, REGION_ZOOM } from '../../../packages/slope-build/src/regions'
import { CLASS_ZOOM, openClasses, SLOPE_DIR, tileOf } from './class-archive'
import { ALPINE_MASSIFS, MASSIFS, RADIUS_M } from './class-points'
import {
  ICGC_CELL_M,
  ICGC_DTM_URL,
  icgcFileVersion,
  openIcgc,
  pixelGridSlope,
  type SampleUtm,
  toUtm31,
} from './icgc'
import { LIDAR_HD_URL, lidarWindow } from './lidar-hd'
import {
  agreement,
  agreementBy,
  byClass,
  type Coverage,
  type ModelReport,
  markdown,
  regressions,
  type Sample,
  type SlopeReport,
  STEP,
} from './slope-report'
import { lambert93 } from './zc-refs'

/**
 * Card #357: after each rebuild, the classes on a fixed grid of points against the ICGC 5 m model
 * and, in the French Alps, the IGN LiDAR HD,
 * with the coverage and the version of the data. Writes the report that is committed, and fails
 * when it is worse than the one before. With `UBAC_ACCEPT=1` it writes a worse one too.
 *
 * Needs the built archives in UBAC_SLOPE_DIR (default ~/ubac-data/slope) and network for both models.
 */
const REPORT = fileURLToPath(new URL('../../../specs/001-capa-pendents/informe', import.meta.url))
const PIXELS = 512
const M_PER_DEG = 111_320
/** The corners of a square turn a little between the two grids: some ground to spare, in metres. */
const SPARE_M = 200

interface Model {
  massifs: typeof MASSIFS
  /** The heights around a point, in the metres that `project` gives. */
  around: (lat: number, lon: number) => Promise<SampleUtm>
  project: typeof toUtm31
}

/**
 * The points of one massif, on the pixel grid of the archive. No data in the model: no point.
 * `taken` holds the points of the massifs before, because two of the squares overlap.
 */
async function samplesOf(
  { name, lat, lon }: (typeof MASSIFS)[number],
  { around, project }: Model,
  classes: ReturnType<typeof openClasses>,
  taken: Set<string>,
): Promise<Sample[]> {
  const sample = await around(lat, lon)
  const degrees = RADIUS_M / M_PER_DEG
  const wide = degrees / Math.cos((lat * Math.PI) / 180)
  const from = tileOf(lat + degrees, lon - wide)
  const to = tileOf(lat - degrees, lon + wide)
  const n = 2 ** CLASS_ZOOM * PIXELS
  const first = (tile: number, part: number) => Math.ceil(((tile + part) * PIXELS) / STEP) * STEP
  const tiles = new Map<string, Awaited<ReturnType<typeof classes.tile>>>()
  const found: Sample[] = []
  for (let py = first(from.y, from.fy); py < (to.y + to.fy) * PIXELS; py += STEP) {
    const la = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (py + 0.5)) / n))) * 180) / Math.PI
    for (let px = first(from.x, from.fx); px < (to.x + to.fx) * PIXELS; px += STEP) {
      const point = `${px}/${py}`
      if (taken.has(point)) continue
      taken.add(point)
      const lo = ((px + 0.5) / n) * 360 - 180
      const reference = pixelGridSlope(sample, la, lo, CLASS_ZOOM, 'pixel', project)
      if (!Number.isFinite(reference)) continue
      const x = Math.floor(px / PIXELS)
      const y = Math.floor(py / PIXELS)
      const key = `${x}/${y}`
      const tile = tiles.get(key) ?? (await classes.tile(x, y))
      tiles.set(key, tile)
      expect([tile.width, tile.height]).toEqual([PIXELS, PIXELS])
      const painted = tile.indices[(py % PIXELS) * PIXELS + (px % PIXELS)] as number
      found.push({ massif: name, painted, reference })
    }
  }
  return found
}

function coverage(): Record<string, Coverage> {
  const { regions } = readManifest(SLOPE_DIR)
  return Object.fromEntries(
    Object.entries(regions).map(([name, entry]) => {
      expect(existsSync(join(SLOPE_DIR, entry.file)), entry.file).toBe(true)
      const [, x, y] = name.split('-').map(Number) as [number, number, number]
      const dates = entry.sources.flatMap(({ lastModified }) =>
        lastModified ? [new Date(lastModified).toISOString().slice(0, 10)] : [],
      )
      return [
        name,
        {
          tiles: entry.tilesByZoom[CLASS_ZOOM] ?? 0,
          expected: baseTilesOf({ z: REGION_ZOOM, x, y }, entry.boxes).length,
          enlarged: entry.overscaledTiles,
          builtAt: entry.builtAt,
          codeHash: entry.codeHash,
          source: dates.sort().at(-1) ?? 'unknown',
        },
      ]
    }),
  )
}

test('the slope classes agree with the references as much as in the last report', async () => {
  const archives = coverage()
  expect(Object.keys(archives), `archives in ${SLOPE_DIR}`).not.toEqual([])
  const icgc = await openIcgc()
  const classes = openClasses()
  const compare = async (
    model: Model,
    reference: ModelReport['reference'],
  ): Promise<ModelReport> => {
    const samples: Sample[] = []
    const taken = new Set<string>()
    for (const massif of model.massifs) {
      const found = await samplesOf(massif, model, classes, taken)
      expect(found.length, `points of ${massif.name}`).toBeGreaterThan(0)
      samples.push(...found)
    }
    return {
      reference,
      all: agreement(samples),
      classes: byClass(samples),
      massifs: agreementBy(samples, ({ massif }) => massif),
    }
  }
  const reach = RADIUS_M + SPARE_M
  let report: SlopeReport
  try {
    report = {
      catalonia: await compare(
        {
          massifs: MASSIFS,
          around: async (lat, lon) =>
            (await icgc.window(lat, lon, Math.ceil(reach / ICGC_CELL_M))).sample,
          project: toUtm31,
        },
        { url: ICGC_DTM_URL, lastModified: await icgcFileVersion() },
      ),
      alps: await compare(
        {
          massifs: ALPINE_MASSIFS,
          around: (lat, lon) => lidarWindow(lat, lon, reach),
          project: lambert93,
        },
        // A live service with no version of its own.
        { url: LIDAR_HD_URL, lastModified: new Date().toISOString().slice(0, 10) },
      ),
      archives,
    }
  } finally {
    classes.close()
  }
  const text = markdown(report)
  console.info(text)
  const file = `${REPORT}.json`
  const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as SlopeReport) : null
  if (before && process.env.UBAC_ACCEPT !== '1') {
    expect(regressions(before, report), 'worse than the last report').toEqual([])
  }
  writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(`${REPORT}.md`, text)
})
