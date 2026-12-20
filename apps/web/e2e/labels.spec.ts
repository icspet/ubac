import { expect, type Page, test } from '@playwright/test'
import { formatElevation } from '../../../packages/map-engine/src/labels/peak-label'
import { MOUNTAIN_MIN_ZOOM } from '../../../packages/map-engine/src/labels/zoom-bands'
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
async function isolateLabels(page: Page) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    map.setTerrain(null)
    for (const layer of map.getStyle().layers) {
      const label =
        layer.id.startsWith('basemap-') ||
        layer.id.startsWith('peak-') ||
        layer.id.startsWith('mountain-')
      if (layer.id !== 'background') {
        map.setLayoutProperty(layer.id, 'visibility', label ? 'visible' : 'none')
      }
    }
  })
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
  }) => {
    await isolateLabels(page)
    await view(page, ANETO, 10)
    const attribution = page.locator('.maplibregl-ctrl-attrib-inner')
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

  test('shows no peak at z8 or below, and some from z9 (SC-004)', async ({ page }) => {
    test.setTimeout(120_000)
    await isolateLabels(page)
    await view(page, ANETO, 9.2)
    await expect
      .poll(async () => (await placedPeaks(page)).length, { timeout: 60_000 })
      .toBeGreaterThan(0)
    for (const zoom of [8.9, 8, 6, 5]) {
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
const MOUNTAIN_CLASSES: Array<{
  cls: string
  from: number
  at: [number, number]
  name: string
}> = [
  { cls: 'range', from: MOUNTAIN_MIN_ZOOM.range, at: [0.4252, 42.7616], name: 'Pyr' },
  { cls: 'valley', from: MOUNTAIN_MIN_ZOOM.valley, at: [0.6865, 42.6245], name: 'Vall de Salenques' },
  { cls: 'glacier', from: MOUNTAIN_MIN_ZOOM.glacier, at: [0.6495, 42.6385], name: 'Glaciar del Aneto' },
  {
    cls: 'ski-area',
    from: MOUNTAIN_MIN_ZOOM['ski-area'],
    at: [0.5442, 42.5652],
    name: 'Cerler',
  },
  {
    cls: 'alpine-hut',
    from: MOUNTAIN_MIN_ZOOM['alpine-hut'],
    at: [0.7638, 42.627],
    name: 'Refugi Espitau de Vielha',
  },
  {
    cls: 'wilderness-hut',
    from: MOUNTAIN_MIN_ZOOM['wilderness-hut'],
    at: [0.7593, 42.5434],
    name: 'Refugi Forestal',
  },
  { cls: 'hamlet', from: MOUNTAIN_MIN_ZOOM.hamlet, at: [0.5384, 42.5927], name: 'Cerler' },
  { cls: 'locality', from: MOUNTAIN_MIN_ZOOM.locality, at: [0.5534, 42.5709], name: 'El Pico' },
  { cls: 'pass', from: MOUNTAIN_MIN_ZOOM.pass, at: [0.553, 42.5551], name: 'Colladeta del Gallinero' },
  { cls: 'lift', from: MOUNTAIN_MIN_ZOOM.lift, at: RESORT, name: '' },
  { cls: 'lift-name', from: MOUNTAIN_MIN_ZOOM['lift-name'], at: RESORT, name: 'Telesilla' },
  { cls: 'piste', from: MOUNTAIN_MIN_ZOOM.piste, at: RESORT, name: '' },
  { cls: 'piste-name', from: MOUNTAIN_MIN_ZOOM['piste-name'], at: RESORT, name: 'Ardillas' },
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
  for (const { cls, from, at, name } of MOUNTAIN_CLASSES) {
    test(`shows ${cls} from z${from} and not below it`, async ({ page }) => {
      test.setTimeout(120_000)
      await isolateLabels(page)
      // From z-0.4 up to the first zoom of the band: none of it is drawn.
      await view(page, at, from - 0.4)
      expect(await placedOfClass(page, cls), `${cls} below z${from}`).toEqual([])
      await view(page, at, from + 0.3)
      await expect
        .poll(async () => (await placedOfClass(page, cls)).length, {
          timeout: 60_000,
          message: `${cls} at z${from + 0.3}`,
        })
        .toBeGreaterThan(0)
      if (name) {
        expect((await placedOfClass(page, cls)).some((n) => n.includes(name))).toBe(true)
      }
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
    ['mountain-names-z12-flat', [0.66, 42.64], 12, 'glacier'],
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
