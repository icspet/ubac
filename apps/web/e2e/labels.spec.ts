import { expect, type Page, test } from '@playwright/test'
import { formatElevation } from '../../../packages/map-engine/src/labels/peak-label'
import {
  MOUNTAIN_MIN_ZOOM,
  maxLabels,
  type Screen,
} from '../../../packages/map-engine/src/labels/zoom-bands'
import { isMissingLabelArchive, realErrors } from './known-errors'

// Places in the committed fixture archives (e2e/fixtures/basemap): Aneto and Pica d'Estats in the
// Pyrenees, Dufourspitze in the Alps. [lng, lat].
const ANETO: [number, number] = [0.6564, 42.6314]
const PICA_D_ESTATS: [number, number] = [1.3977, 42.6667]
const DUFOURSPITZE: [number, number] = [7.8667, 45.937]
// A chairlift of the Cerler ski area, where the fixture holds tiles down to z14 (T010, T011).
const RESORT: [number, number] = [0.5451, 42.5742]
// One peak layer and one source per region. The fixtures hold a Pyrenees archive only (it also has
// the Dufourspitze tile), so the Alps archive answers 404: the missing-region case of FR-011.
const PEAK_LAYERS = ['peak-label-pyrenees', 'peak-label-alps']
const PEAK_SOURCES = ['ubac-muntanya-pyrenees', 'ubac-muntanya-alps']

interface PlacedPeak {
  name: string
  ele: string | undefined
}

declare global {
  interface Window {
    __labelErrors?: string[]
  }
}

/** Shows only the label layers on a flat map, so no elevation data is read and the pixels are the labels. */
async function isolateLabels(page: Page, keepTerrain = false) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate((keep) => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    if (!keep) map.setTerrain(null)
    for (const layer of map.getStyle().layers) {
      const label =
        layer.id.startsWith('basemap-') ||
        layer.id.startsWith('peak-') ||
        layer.id.startsWith('mountain-')
      if (layer.id !== 'background') {
        map.setLayoutProperty(layer.id, 'visibility', label ? 'visible' : 'none')
      }
    }
  }, keepTerrain)
}

/** Moves the camera, then waits for the frame that asks for the tiles of the new view. */
async function view(page: Page, center: [number, number], zoom: number, pitch = 0, bearing = 0) {
  await page.evaluate(
    async ([c, z, p, b]) => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      const rendered = new Promise<void>((resolve) => map.once('render', () => resolve()))
      map.jumpTo({ center: c, zoom: z, pitch: p, bearing: b })
      await rendered
    },
    [center, zoom, pitch, bearing] as const,
  )
  await page.waitForFunction(
    () => {
      const map = window.__ubacMap
      return Boolean(map?.loaded() && !map.isMoving())
    },
    undefined,
    { timeout: 60_000 },
  )
}

/** The peaks MapLibre placed on screen (the collision pass has run), with the name and the raw `ele`. */
function placedPeaks(page: Page): Promise<PlacedPeak[]> {
  return page.evaluate((layers) => {
    const map = window.__ubacMap
    const features = map?.queryRenderedFeatures(undefined, { layers }) ?? []
    return features.map((f) => ({
      name: String(f.properties?.name ?? ''),
      ele: f.properties?.ele === undefined ? undefined : String(f.properties.ele),
    }))
  }, PEAK_LAYERS)
}

/** The peaks in the fixture tiles in view, whether placed or not: where the expected values come from. */
function peaksInTiles(page: Page): Promise<PlacedPeak[]> {
  return page.evaluate((sources) => {
    const map = window.__ubacMap
    const features = sources.flatMap(
      (source) => map?.querySourceFeatures(source, { sourceLayer: 'peak' }) ?? [],
    )
    return features.map((f) => ({
      name: String(f.properties?.name ?? ''),
      ele: f.properties?.ele === undefined ? undefined : String(f.properties.ele),
    }))
  }, PEAK_SOURCES)
}

async function expectPeak(page: Page, namePart: string) {
  await expect
    .poll(async () => (await placedPeaks(page)).some((p) => p.name.includes(namePart)), {
      timeout: 60_000,
      message: `${namePart} is placed`,
    })
    .toBe(true)
  const placed = (await placedPeaks(page)).find((p) => p.name.includes(namePart))
  const inTiles = (await peaksInTiles(page)).find((p) => p.name.includes(namePart))
  // The elevation to show is the one the fixture tile holds, written in whole metres.
  expect(placed?.ele, `${namePart} has an elevation`).toBeDefined()
  expect(placed?.ele).toBe(inTiles?.ele)
  return formatElevation(placed?.ele)
}

test.describe('labels', () => {
  test('credits OpenStreetMap with its copyright link, and Protomaps (FR-010)', async ({
    page,
    isMobile,
  }) => {
    await isolateLabels(page)
    await view(page, ANETO, 10)
    const attribution = page.locator('.maplibregl-ctrl-attrib-inner')
    // On a phone the credits start behind the "i" button (#153).
    if (isMobile) await page.locator('.maplibregl-ctrl-attrib-button').tap()
    await expect(attribution).toContainText('© OpenStreetMap contributors')
    await expect(attribution).toContainText('Protomaps')
    const link = attribution.getByRole('link', { name: '© OpenStreetMap contributors' })
    await expect(link).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright')
    // One credit per source, not one per archive.
    await expect(attribution.getByText('© OpenStreetMap contributors')).toHaveCount(1)
  })

  test("shows Aneto and Pica d'Estats with their elevation at z10 (SC-004)", async ({ page }) => {
    test.setTimeout(120_000)
    await isolateLabels(page)
    await view(page, ANETO, 10)
    const aneto = await expectPeak(page, 'Aneto')
    expect(aneto).toMatch(/^\d{4} m$/)
    await view(page, PICA_D_ESTATS, 10)
    const pica = await expectPeak(page, "Pica d'Estats")
    expect(pica).toMatch(/^\d{4} m$/)
  })

  test('shows Dufourspitze with 4634 m at z10 (SC-004)', async ({ page }) => {
    test.setTimeout(120_000)
    await isolateLabels(page)
    await view(page, DUFOURSPITZE, 10)
    expect(await expectPeak(page, 'Dufourspitze')).toBe('4634 m')
  })

  test('shows no peak at z9 or below, and some from z10 (SC-004, T013)', async ({ page }) => {
    test.setTimeout(120_000)
    await isolateLabels(page)
    await view(page, ANETO, 10.2)
    await expect
      .poll(async () => (await placedPeaks(page)).length, { timeout: 60_000 })
      .toBeGreaterThan(0)
    for (const zoom of [9.9, 9, 8, 6, 5]) {
      await view(page, ANETO, zoom)
      expect(await placedPeaks(page), `z${zoom}`).toEqual([])
    }
  })

  test('shows ten peaks or more in the Pyrenees view at pitch 62 (SC-004)', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'mobile', 'The 390 px screen holds fewer labels (SC-003).')
    test.setTimeout(120_000)
    await isolateLabels(page)
    await view(page, [1.0, 42.65], 11.6, 62)
    await expect
      .poll(async () => (await placedPeaks(page)).filter((p) => p.ele).length, {
        timeout: 60_000,
      })
      .toBeGreaterThanOrEqual(10)
  })

  for (const pitch of [0, 45, 70]) {
    test(`keeps the labels upright to the screen at pitch ${pitch} (SC-007)`, async ({ page }) => {
      test.setTimeout(120_000)
      await isolateLabels(page)
      await view(page, ANETO, 11, pitch, 35)
      await expect
        .poll(async () => (await placedPeaks(page)).length, { timeout: 60_000 })
        .toBeGreaterThan(0)
      const alignment = await page.evaluate((layer) => {
        const map = window.__ubacMap
        return {
          pitch: map?.getLayoutProperty(layer, 'text-pitch-alignment'),
          rotation: map?.getLayoutProperty(layer, 'text-rotation-alignment'),
          iconPitch: map?.getLayoutProperty(layer, 'icon-pitch-alignment'),
          iconRotation: map?.getLayoutProperty(layer, 'icon-rotation-alignment'),
          bearing: map?.getBearing(),
          mapPitch: map?.getPitch(),
        }
      }, PEAK_LAYERS[0] as string)
      expect(alignment).toMatchObject({
        pitch: 'viewport',
        rotation: 'viewport',
        iconPitch: 'viewport',
        iconRotation: 'viewport',
        bearing: 35,
      })
      expect(alignment.mapPitch).toBeCloseTo(pitch, 0)
    })
  }

  test("keeps the other region's peaks, with no console errors, when one archive is missing (FR-011)", async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isMissingLabelArchive(msg)) errors.push(msg.text())
    })
    // The fixtures have no Alps archive: it answers 404 while the Pyrenees one is read.
    const alps = page.waitForResponse((r) => r.url().includes('ubac-muntanya-alps'))
    await isolateLabels(page)
    await view(page, ANETO, 10)
    expect((await alps).status()).toBe(404)
    await expectPeak(page, 'Aneto')
    expect(realErrors(errors)).toEqual([])
  })

  test('keeps the map working, with no console errors, when the archives are missing (FR-011)', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isMissingLabelArchive(msg)) errors.push(msg.text())
    })
    await page.route('**/basemap-data/**', (route) => route.fulfill({ status: 404 }))
    const basemap = page.waitForResponse((r) => r.url().endsWith('/basemap.pmtiles'))
    const pyrenees = page.waitForResponse((r) => r.url().includes('ubac-muntanya-pyrenees'))
    await isolateLabels(page)
    await view(page, ANETO, 11)
    expect((await basemap).status()).toBe(404)
    expect((await pyrenees).status()).toBe(404)
    // The error reaches the page a few frames after the response: let two frames pass.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    expect(await placedPeaks(page)).toEqual([])
    expect(realErrors(errors)).toEqual([])
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible()
    // The map still moves.
    await view(page, PICA_D_ESTATS, 12)
    expect(await page.evaluate(() => window.__ubacMap?.getZoom())).toBeCloseTo(12, 5)
  })
})

// The other mountain names (T010) and the lines (T011), each with a place in the fixture where it
// is found (read from the fixture tiles) and the zoom its band starts at (FR-004).
const REGIONS = ['pyrenees', 'alps']
const MOUNTAIN_CLASSES: Array<{ cls: keyof typeof MOUNTAIN_MIN_ZOOM; at: [number, number] }> = [
  { cls: 'range', at: [0.4252, 42.7616] },
  { cls: 'valley', at: [0.6865, 42.6245] },
  { cls: 'glacier', at: [0.6495, 42.6385] },
  { cls: 'ski-area', at: [0.8744, 42.473] },
  { cls: 'alpine-hut', at: [0.7638, 42.627] },
  { cls: 'wilderness-hut', at: [0.8092, 42.6046] },
  { cls: 'hamlet', at: [0.5384, 42.5927] },
  { cls: 'locality', at: [0.5534, 42.5709] },
  { cls: 'pass', at: [0.553, 42.5551] },
  { cls: 'lift', at: RESORT },
  { cls: 'lift-name', at: RESORT },
  { cls: 'piste', at: RESORT },
  { cls: 'piste-name', at: RESORT },
]

/** The features of the layers of one class (both regions) that MapLibre placed on screen. */
function placedOfClass(page: Page, cls: string) {
  return page.evaluate(
    ([c, regions]) => {
      const map = window.__ubacMap
      const layers = (regions as string[]).map((r) => `mountain-${c}-${r}`)
      return (map?.queryRenderedFeatures(undefined, { layers }) ?? []).map((f) =>
        String(f.properties?.name ?? ''),
      )
    },
    [cls, REGIONS] as const,
  )
}

test.describe('labels: other mountain names, lifts and pistes (T010, T011)', () => {
  for (const { cls, at } of MOUNTAIN_CLASSES) {
    const from = MOUNTAIN_MIN_ZOOM[cls]
    test(`shows ${cls} from z${from} and not below it`, async ({ page }) => {
      test.setTimeout(120_000)
      await isolateLabels(page)
      // Only this class is drawn, so no other name can take its place in the collision pass.
      await page.evaluate((c) => {
        const map = window.__ubacMap
        for (const layer of map?.getStyle().layers ?? []) {
          if (!layer.id.startsWith('mountain-')) continue
          const own = layer.id.startsWith(`mountain-${c}-`)
          map?.setLayoutProperty(layer.id, 'visibility', own ? 'visible' : 'none')
        }
        for (const id of ['peak-label-pyrenees', 'peak-label-alps']) {
          map?.setLayoutProperty(id, 'visibility', 'none')
        }
        for (const layer of map?.getStyle().layers ?? []) {
          if (layer.id.startsWith('basemap-place')) {
            map?.setLayoutProperty(layer.id, 'visibility', 'none')
          }
        }
      }, cls)
      // Just below the band none of it is drawn; just inside it, some is.
      await view(page, at, from - 0.4)
      expect(await placedOfClass(page, cls), `${cls} below z${from}`).toEqual([])
      await view(page, at, from + 0.3)
      await expect
        .poll(async () => (await placedOfClass(page, cls)).length, {
          timeout: 60_000,
          message: `${cls} at z${from + 0.3}`,
        })
        .toBeGreaterThan(0)
    })
  }

  test('draws no ski touring route and no difficulty colour on a piste (FR-007, FR-022)', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await isolateLabels(page)
    await view(page, RESORT, 14.3)
    await expect
      .poll(async () => (await placedOfClass(page, 'piste')).length, { timeout: 60_000 })
      .toBeGreaterThan(0)
    const drawn = await page.evaluate((regions) => {
      const map = window.__ubacMap
      const layers = regions.map((r) => `mountain-piste-${r}`)
      const kinds = (map?.queryRenderedFeatures(undefined, { layers }) ?? []).map((f) =>
        String(f.properties?.['piste:type']),
      )
      const colours = layers.map((l) => map?.getPaintProperty(l, 'line-color'))
      return { kinds, colours }
    }, REGIONS)
    expect(drawn.kinds.length).toBeGreaterThan(0)
    for (const kind of drawn.kinds) expect(['downhill', 'nordic']).toContain(kind)
    for (const colour of drawn.colours) expect(typeof colour).toBe('string')
  })
})

test.describe('labels: visual baselines', () => {
  /** Hides the page chrome, so the baseline is the canvas alone. */
  async function canvasOnly(page: Page) {
    await page.evaluate(() => {
      const canvas = document.querySelector('canvas.maplibregl-canvas')
      for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
        if (!el.contains(canvas) && !canvas?.contains(el)) el.style.visibility = 'hidden'
      }
    })
  }

  for (const [name, center, zoom, cls] of [
    ['mountain-names-z12-flat', [0.66, 42.64], 12, 'valley'],
    ['resort-lines-z14-flat', RESORT, 14.2, 'piste-name'],
  ] as const) {
    test(`${name} matches the visual baseline`, async ({ page }) => {
      test.setTimeout(120_000)
      await isolateLabels(page)
      await view(page, [...center], zoom)
      await expect
        .poll(async () => (await placedOfClass(page, cls)).length, { timeout: 60_000 })
        .toBeGreaterThan(0)
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            window.__ubacMap?.once('idle', () => resolve())
            window.__ubacMap?.triggerRepaint()
          }),
      )
      await canvasOnly(page)
      await expect(page.locator('canvas.maplibregl-canvas')).toHaveScreenshot(`${name}.png`, {
        maxDiffPixels: 400,
      })
    })
  }

  for (const [name, center, zoom, pitch] of [
    ['peaks-z10-flat', ANETO, 10, 0],
    ['peaks-z11-pitch62', ANETO, 11.4, 62],
  ] as const) {
    test(`${name} matches the visual baseline`, async ({ page }) => {
      test.setTimeout(120_000)
      await isolateLabels(page)
      await view(page, center, zoom, pitch)
      await expect
        .poll(async () => (await placedPeaks(page)).length, { timeout: 60_000 })
        .toBeGreaterThan(0)
      // Let the fade-in of the symbols finish before the picture is taken.
      await page.evaluate(
        () =>
          new Promise<void>((resolve) => {
            window.__ubacMap?.once('idle', () => resolve())
            window.__ubacMap?.triggerRepaint()
          }),
      )
      await canvasOnly(page)
      await expect(page.locator('canvas.maplibregl-canvas')).toHaveScreenshot(`${name}.png`, {
        maxDiffPixels: 400,
      })
    })
  }
})

// T012: density per band (SC-003) and labels behind a ridge (SC-007). Run against the real
// archives (`UBAC_E2E_REAL=1` and a server that serves `~/ubac-data`), the counts are reported and
// the thresholds are not asserted: they are what the tuning session decides (T013).
const REAL = Boolean(process.env.UBAC_E2E_REAL)
// The slow measurements (ridge views, orbit) run on demand, not in CI: they cost minutes under SwiftShader.
const MEASURE = REAL || Boolean(process.env.UBAC_E2E_MEASURE)

/** One fixed view per band of `maxLabels`: below z9, z9 to z10, z11 to z12, z13 and above. */
const BAND_ZOOMS = [6.5, 9.5, 11.6, 13.5]
/** Just under the next band: the densest view each limit has to hold at. */
const BAND_EDGE_ZOOMS = [8.9, 10.9, 12.9]

const DENSITY_VIEWS: Array<{ name: string; centre: [number, number]; real: boolean }> = [
  { name: 'pyrenees-cerler', centre: RESORT, real: false },
  { name: 'pyrenees-app-view', centre: [1.55, 42.62], real: true },
  { name: 'alps-chamonix', centre: [6.87, 45.88], real: true },
]

interface Label {
  cls: string
  name: string
}

/** Reports one measurement: in the test log, where `validation.md` is written from. */
function report(
  info: { annotations: Array<{ type: string; description?: string }> },
  line: string,
) {
  info.annotations.push({ type: 'labels', description: line })
  console.info(`LABELS ${line}`)
}

/** Waits for the frame after the last tile and the end of the symbol fade-in. */
function settle(page: Page) {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__ubacMap?.once('idle', () => resolve())
        window.__ubacMap?.triggerRepaint()
      }),
  )
}

/** The symbols MapLibre placed on screen, once per feature (a tile edge repeats a feature). */
function renderedLabels(page: Page): Promise<Label[]> {
  return page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    const layers = map
      .getStyle()
      .layers.filter(
        (l) =>
          l.type === 'symbol' &&
          /^(basemap|peak|mountain)-/.test(l.id) &&
          map.getLayoutProperty(l.id, 'visibility') !== 'none',
      )
      .map((l) => l.id)
    const seen = new Map<string, { cls: string; name: string }>()
    for (const f of map.queryRenderedFeatures(undefined, { layers })) {
      const name = String(f.properties?.name ?? '')
      const at = f.geometry.type === 'Point' ? JSON.stringify(f.geometry.coordinates) : ''
      seen.set(`${f.layer.id}|${name}|${at}`, {
        cls: f.layer.id.replace(/-(pyrenees|alps)$/, ''),
        name,
      })
    }
    return [...seen.values()]
  })
}

/** The labels once their count stops changing between two frames. */
async function settledLabels(page: Page): Promise<Label[]> {
  await settle(page)
  let labels = await renderedLabels(page)
  for (let i = 0; i < 20; i++) {
    await settle(page)
    const next = await renderedLabels(page)
    const same = next.length === labels.length
    labels = next
    if (same) break
  }
  return labels
}

function byClass(labels: Label[]): string {
  const counts = new Map<string, number>()
  for (const { cls } of labels) counts.set(cls, (counts.get(cls) ?? 0) + 1)
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([cls, n]) => `${cls} ${n}`)
    .join(', ')
}

test.describe('labels: density per band (SC-003)', () => {
  for (const { name, centre, real } of DENSITY_VIEWS) {
    test(`counts the labels at ${name} in each band`, async ({ page }, info) => {
      test.skip(real && !REAL, 'Needs the real archives.')
      test.setTimeout(240_000)
      const screen: Screen = info.project.name === 'mobile' ? 'mobile' : 'desktop'
      await page.setViewportSize(
        screen === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      )
      // Flat at every band, with no relief; on the real archives also the pitch of the Pyrenees
      // view over the relief, which shows far more ground and so more names.
      const shots = BAND_ZOOMS.map((zoom) => ({ zoom, pitch: 0 }))
      // A band gets denser as it zooms in: its top edge is the worst case against its limit.
      if (REAL) shots.push(...BAND_EDGE_ZOOMS.map((zoom) => ({ zoom, pitch: 0 })))
      if (REAL) shots.push({ zoom: 11.6, pitch: 62 })
      for (const { zoom, pitch } of shots) {
        if (pitch === 0 && zoom === BAND_ZOOMS[0]) await isolateLabels(page)
        if (pitch > 0) await isolateLabels(page, true)
        await view(page, centre, zoom, pitch)
        const labels = await settledLabels(page)
        const max = maxLabels(zoom, screen, pitch)
        report(
          info,
          `${screen} ${name} z${zoom} pitch ${pitch}: ${labels.length} of ${max} (${byClass(labels)})`,
        )
        if (!REAL) {
          expect(labels.length, `${name} z${zoom}`).toBeLessThanOrEqual(max)
          if (zoom >= 9) expect(labels.length, `${name} z${zoom}`).toBeGreaterThan(0)
        }
      }
    })
  }
})

// Three fixed views at pitch 70, each looking at the massif from another side, so that ridges
// stand between the camera and some of the names.
const RIDGE_VIEWS: Array<{ name: string; centre: [number, number]; bearing: number }> = [
  { name: 'aneto-from-the-south', centre: ANETO, bearing: 0 },
  { name: 'aneto-from-the-north-east', centre: ANETO, bearing: 215 },
  { name: 'pica-d-estats-from-the-east', centre: PICA_D_ESTATS, bearing: 270 },
]

interface Alone {
  layer: string
  name: string
  pixels: number
  /** Where the label's anchor is on the screen, in CSS pixels. */
  x: number
  y: number
}

/**
 * SC-007 holds for peaks: no peak is drawn over the ridge that hides it. Far place names in the
 * plain may be (Alex, T013, 2026-12-21: he wants to see names far away), so the views report them
 * and fail only on a peak.
 */
const SC007_ENFORCED = true

interface RidgeResult {
  /** Point labels in view that the line of sight from the camera crosses terrain for. */
  hidden: number
  /** Of those, the ones MapLibre placed, and the pixels each one changes when drawn alone. */
  placedHidden: Alone[]
  /** Placed labels with a clear line of sight: the same measure, to show the method sees labels. */
  placedClear: Alone[]
  candidates: number
}

/** Pixels that change when one label is drawn alone on a map with no labels: below it, none is drawn. */
const DRAWN_PIXELS = 40

test.describe('labels: behind a ridge at pitch 70 (SC-007)', () => {
  for (const { name, centre, bearing } of RIDGE_VIEWS) {
    test(`does not draw labels over the ridge that hides them: ${name}`, async ({ page }, info) => {
      test.skip(!MEASURE, 'Slow measurement: set UBAC_E2E_MEASURE=1 (see validation.md).')
      test.setTimeout(240_000)
      await page.goto('/')
      await page.locator('[data-map-ready]').waitFor()
      await view(page, centre, 11.4, 70, bearing)
      // The terrain needs its elevation tiles before a line of sight can be tested.
      await page.waitForFunction(
        (c) => typeof window.__ubacMap?.queryTerrainElevation(c as [number, number]) === 'number',
        centre,
        { timeout: 60_000 },
      )
      await settledLabels(page)
      const result = await page.evaluate(async (): Promise<RidgeResult> => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        const labelLayers = map
          .getStyle()
          .layers.filter((l) => l.type === 'symbol' && /^(basemap|peak|mountain)-/.test(l.id))
          .map((l) => l.id)
        // The camera sits behind the centre of the screen, along the pitch and the bearing, at the
        // distance that makes the canvas height span the vertical field of view. Over a few tens
        // of km a flat local grid is exact enough for a line of sight.
        const rad = Math.PI / 180
        const centre = map.getCenter()
        const centreHeight = map.queryTerrainElevation(centre)
        if (typeof centreHeight !== 'number') throw new Error('the terrain has no elevation yet')
        const metresPerPixel =
          (40075016.686 * Math.cos(centre.lat * rad)) / (512 * 2 ** map.getZoom())
        const canvasHeight = map.getCanvas().getBoundingClientRect().height
        const away =
          (canvasHeight / 2 / Math.tan((map.getVerticalFieldOfView() * rad) / 2)) * metresPerPixel
        const metresPerDegree = 111_320
        const camLat =
          centre.lat -
          (away * Math.sin(map.getPitch() * rad) * Math.cos(map.getBearing() * rad)) /
            metresPerDegree
        const camLng =
          centre.lng -
          (away * Math.sin(map.getPitch() * rad) * Math.sin(map.getBearing() * rad)) /
            (metresPerDegree * Math.cos(centre.lat * rad))
        const camHeight = centreHeight + away * Math.cos(map.getPitch() * rad)

        /** True when terrain stands more than 30 m above the line from the camera to the point. */
        function behindTerrain(lng: number, lat: number): boolean | null {
          const ground = map?.queryTerrainElevation([lng, lat])
          if (typeof ground !== 'number') return null
          const steps = 240
          for (let i = 1; i < steps * 0.97; i++) {
            const t = i / steps
            const terrain = map?.queryTerrainElevation([
              camLng + (lng - camLng) * t,
              camLat + (lat - camLat) * t,
            ])
            if (typeof terrain !== 'number') continue
            if (camHeight + (ground - camHeight) * t < terrain - 30) return true
          }
          return false
        }

        // Every point label in the tiles in view, whether placed or not.
        const { width, height } = map.getCanvas().getBoundingClientRect()
        const inView = new Map<string, { layer: string; name: string; lng: number; lat: number }>()
        for (const layer of labelLayers) {
          const source = map.getLayer(layer)?.source
          const sourceLayer = map.getLayer(layer)?.sourceLayer
          if (!source || !sourceLayer) continue
          for (const f of map.querySourceFeatures(source, { sourceLayer })) {
            if (f.geometry.type !== 'Point' || !f.properties?.name) continue
            const [lng, lat] = f.geometry.coordinates as [number, number]
            const p = map.project([lng, lat])
            if (p.x < 0 || p.y < 0 || p.x > width || p.y > height) continue
            inView.set(`${layer}|${f.properties.name}`, {
              layer,
              name: String(f.properties.name),
              lng,
              lat,
            })
          }
        }
        const placed = new Set(
          map
            .queryRenderedFeatures(undefined, { layers: labelLayers })
            .map((f) => `${f.layer.id}|${f.properties?.name}`),
        )

        let hidden = 0
        type Anchor = { layer: string; name: string; lng: number; lat: number }
        const hiddenPlaced: Anchor[] = []
        const clearPlaced: Anchor[] = []
        for (const [key, f] of inView) {
          const behind = behindTerrain(f.lng, f.lat)
          if (behind === true) {
            hidden++
            if (placed.has(key)) hiddenPlaced.push(f)
          } else if (behind === false && placed.has(key)) {
            clearPlaced.push(f)
          }
        }

        // Pixel test: draw one label alone on the map and count what changes against no labels.
        const snapshot = () =>
          new Promise<string>((resolve) => {
            map.once('render', () => resolve(map.getCanvas().toDataURL('image/png')))
            map.triggerRepaint()
          })
        const idle = () =>
          new Promise<void>((resolve) => {
            map.once('idle', () => resolve())
            map.triggerRepaint()
          })
        const decode = async (url: string) => {
          const bitmap = await createImageBitmap(await (await fetch(url)).blob())
          const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new Error('no 2d context')
          ctx.drawImage(bitmap, 0, 0)
          return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
        }
        const changed = async (a: string, b: string) => {
          const [da, db] = await Promise.all([decode(a), decode(b)])
          let n = 0
          for (let i = 0; i < da.length; i += 4) {
            const d =
              Math.abs((da[i] ?? 0) - (db[i] ?? 0)) +
              Math.abs((da[i + 1] ?? 0) - (db[i + 1] ?? 0)) +
              Math.abs((da[i + 2] ?? 0) - (db[i + 2] ?? 0))
            if (d > 24) n++
          }
          return n
        }

        const filters = new Map(labelLayers.map((id) => [id, map.getFilter(id)]))
        for (const id of labelLayers) map.setLayoutProperty(id, 'visibility', 'none')
        await idle()
        const empty = await snapshot()
        const alone = async (list: Anchor[]) => {
          const out: Alone[] = []
          for (const { layer, name, lng, lat } of list.slice(0, 6)) {
            map.setFilter(layer, ['==', ['get', 'name'], name])
            map.setLayoutProperty(layer, 'visibility', 'visible')
            await idle()
            const { x, y } = map.project([lng, lat])
            out.push({ layer, name, x, y, pixels: await changed(empty, await snapshot()) })
            map.setLayoutProperty(layer, 'visibility', 'none')
            map.setFilter(layer, filters.get(layer) ?? null)
          }
          return out
        }
        const placedHidden = await alone(hiddenPlaced)
        const placedClear = await alone(clearPlaced)
        for (const id of labelLayers) map.setLayoutProperty(id, 'visibility', 'visible')
        return { hidden, placedHidden, placedClear, candidates: inView.size }
      })
      const drawnOver = result.placedHidden.filter((l) => l.pixels > DRAWN_PIXELS)
      const list = (items: Alone[]) => items.map((l) => `${l.name} ${l.pixels} px`).join(', ')
      report(
        info,
        `${name}: ${result.candidates} point labels in view, ${result.hidden} behind terrain, ` +
          `${result.placedHidden.length} of those placed, ${drawnOver.length} drawn over the ridge` +
          `${drawnOver.length ? ` (${list(drawnOver)})` : ''}; ` +
          `placed behind terrain: ${list(result.placedHidden) || 'none'}; ` +
          `control: ${list(result.placedClear) || 'none'}`,
      )
      // The method must see labels (a clear one changes pixels) and must see ridges.
      expect(
        result.placedClear.some((l) => l.pixels > DRAWN_PIXELS),
        'a label with a clear line of sight is drawn',
      ).toBe(true)
      expect(result.candidates, 'point labels in view').toBeGreaterThan(0)
      // A picture of the view for the report: a red ring on each label drawn over a ridge, a blue
      // one on each label that sits behind a ridge and is not drawn.
      await settledLabels(page)
      await page.evaluate(
        (rings) => {
          const canvas = document.querySelector('canvas.maplibregl-canvas')
          const box = canvas?.getBoundingClientRect()
          for (const { x, y, drawn } of rings) {
            const ring = document.createElement('div')
            ring.style.cssText =
              `position:fixed;width:26px;height:26px;border-radius:50%;pointer-events:none;` +
              `left:${(box?.left ?? 0) + x - 13}px;top:${(box?.top ?? 0) + y - 13}px;` +
              `border:3px solid ${drawn ? 'red' : 'dodgerblue'}`
            document.body.append(ring)
          }
        },
        result.placedHidden.map((l) => ({ x: l.x, y: l.y, drawn: l.pixels > DRAWN_PIXELS })),
      )
      await info.attach(`ridge-${name}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      })
      if (SC007_ENFORCED) {
        const peaks = drawnOver.filter((l) => l.layer.startsWith('peak-'))
        expect(peaks, 'peaks drawn over the ridge').toEqual([])
      }
    })
  }
})
