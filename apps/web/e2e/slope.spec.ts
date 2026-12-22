import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'
import { isMissingArchive, realErrors } from './known-errors'
import { pickView } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'

declare global {
  interface Window {
    __slopeTiles?: number
    __slopeLoaded?: string[]
    __mapErrors?: string[]
  }
}

// Slope tiles come from the committed fixture archive (e2e/fixtures/slope), which
// playwright.config.ts serves at /slope-data/. It holds the Aneto z13 tiles, their parents down
// to z8 and one all-flat z13 tile in Tarbes; every other tile of the region is missing.
const ANETO: [number, number] = [0.6563, 42.6314]
const TARBES: [number, number] = [0.0659, 43.17]
// Region 6/33/22 has no archive in the fixture folder, so the server answers 404.
const CHAMONIX: [number, number] = [6.8694, 45.9237]

interface SlopeResponse {
  url: string
  status: number
  range: string | undefined
}

/** Collects console errors, page errors and every response from /slope-data/. */
function watch(page: Page) {
  const problems: string[] = []
  const responses: SlopeResponse[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !isMissingArchive(msg)) problems.push(msg.text())
  })
  page.on('response', (response) => {
    if (!response.url().includes('/slope-data/')) return
    responses.push({
      url: new URL(response.url()).pathname,
      status: response.status(),
      range: response.request().headers().range,
    })
  })
  return { problems, responses }
}

/** Counts slope tiles that really loaded and collects map errors, then shows the layer. */
async function showSlope(page: Page) {
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    window.__slopeTiles = 0
    window.__slopeLoaded = []
    window.__mapErrors = []
    // MapLibre marks a failed tile as loaded for the source and reports the failure on the
    // map's error event, not the console, so count loaded tiles and collect errors instead.
    map.on('sourcedata', (e) => {
      if (e.sourceId === 'ubac-slope' && e.tile?.state === 'loaded') {
        window.__slopeTiles = (window.__slopeTiles ?? 0) + 1
        const { z, x, y } = e.tile.tileID.canonical
        window.__slopeLoaded?.push(`${z}/${x}/${y}`)
      }
    })
    map.on('error', (e) => window.__mapErrors?.push(String(e.error?.message ?? e.error)))
    map.setLayoutProperty('slope', 'visibility', 'visible')
  })
}

/** The slope tile under a point: z13 tiles stand in above z13, where MapLibre overzooms. */
function tileUnder([lng, lat]: [number, number], zoom: number): string {
  const z = Math.min(zoom, 13)
  const n = 2 ** z
  const rad = (lat * Math.PI) / 180
  const x = Math.floor(((lng + 180) / 360) * n)
  const y = Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)
  return `${z}/${x}/${y}`
}

/** Jumps to a view and waits until the slope tile under its centre has loaded. */
async function jumpAndWaitForTiles(page: Page, center: [number, number], zoom: number) {
  await page.evaluate(
    ([c, z]) => {
      window.__slopeLoaded = []
      const map = window.__ubacMap
      map?.jumpTo({ center: c, zoom: z, pitch: 0 })
      // Above z13 the view reuses z13 tiles already loaded, which fires no new event: reload them.
      map?.refreshTiles('ubac-slope')
    },
    [center, zoom] as const,
  )
  await page.waitForFunction(
    (key) => window.__slopeLoaded?.includes(key),
    tileUnder(center, zoom),
    {
      timeout: 30_000,
    },
  )
}

// The legend reads Mapterhorn's coverage and attribution: a fixed answer keeps its size steady.
// Also for opening the page: on a slow runner that alone can take the default 30 s.
test.describe.configure({ timeout: 90_000 })

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test.describe('slope layer', () => {
  test('is hidden by default', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const visibility = await page.evaluate(() =>
      window.__ubacMap?.getLayoutProperty('slope', 'visibility'),
    )
    expect(visibility).toBe('none')
  })

  test('loads class tiles from /slope-data/ at zoom 10 to 16 without errors', async ({ page }) => {
    test.setTimeout(120_000)
    const { problems, responses } = watch(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await showSlope(page)

    // 10 is Zmin, 13 the deepest level of the archive, 14 and 16 are overzoomed from it.
    for (const zoom of [10, 13, 14, 16]) await jumpAndWaitForTiles(page, ANETO, zoom)

    expect(realErrors(await page.evaluate(() => window.__mapErrors))).toEqual([])
    expect(realErrors(problems)).toEqual([])
    // Range reads of the one region archive: the header first, then tile bytes.
    expect(responses.length).toBeGreaterThanOrEqual(2)
    for (const r of responses) {
      expect(r.url).toBe('/slope-data/slope-6-32-23.pmtiles')
      expect(r.status).toBe(206)
      expect(r.range).toMatch(/^bytes=\d+-\d+$/)
    }
  })

  test('asks for no slope tiles below Zmin', async ({ page }) => {
    test.setTimeout(90_000)
    const { responses } = watch(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await page.evaluate((c) => window.__ubacMap?.jumpTo({ center: c, zoom: 9, pitch: 0 }), ANETO)
    await showSlope(page)
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const map = window.__ubacMap
          map?.once('idle', () => resolve())
          map?.triggerRepaint()
        }),
    )
    expect(await page.evaluate(() => window.__ubacMap?.getZoom())).toBe(9)
    expect(await page.evaluate(() => window.__slopeTiles)).toBe(0)
    expect(responses).toEqual([])

    // One level up, the same view reads the archive: the check above could have failed.
    await jumpAndWaitForTiles(page, ANETO, 10)
    expect(responses.length).toBeGreaterThan(0)
  })

  test('loads the flat tile and a view outside the archives without errors', async ({ page }) => {
    test.setTimeout(90_000)
    const { problems, responses } = watch(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await showSlope(page)

    // All class 0: the tile exists, so it is data, and it paints nothing.
    await jumpAndWaitForTiles(page, TARBES, 13)
    // No archive: the protocol answers a transparent tile, which MapLibre counts as loaded.
    await jumpAndWaitForTiles(page, CHAMONIX, 12)

    expect(responses.some((r) => r.url === '/slope-data/slope-6-33-22.pmtiles')).toBe(true)
    expect(
      responses.filter((r) => r.url === '/slope-data/slope-6-33-22.pmtiles').map((r) => r.status),
    ).toContain(404)
    expect(realErrors(await page.evaluate(() => window.__mapErrors))).toEqual([])
    expect(realErrors(problems)).toEqual([])
  })
})

/** Centre of a z13 tile, so a test view can keep its corners inside the tiles of the fixture. */
function tileCentre(x: number, y: number): [number, number] {
  const n = 2 ** 13
  const lng = ((x + 0.5) / n) * 360 - 180
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / n))) * 180) / Math.PI
  return [lng, lat]
}

// The fixture holds 13/4109 to 4111/3021 around the Aneto and the all-flat 13/4097/3002 in
// Tarbes, with no z13 neighbours. At z15 a z13 tile is 2048 px wide, so a view centred on one
// keeps all five points inside those tiles on desktop (1440x900) and mobile. Not z14: the Aneto
// summit is 3,800 m high, and once the terrain loads the lower ground at the corners lies
// farther from the camera, which on desktop puts them in the rows above and below.
const ANETO_TILE = tileCentre(4110, 3021)
const TARBES_TILE = tileCentre(4097, 3002)

test.describe('coverage message', () => {
  const message = (page: Page) => page.getByText('No slope data here yet')
  const legend = (page: Page) => page.getByRole('region', { name: 'Slope legend' })

  /** Opens the app with the layer on, then jumps to a view and waits for its coverage check. */
  async function viewAt(
    page: Page,
    center: [number, number],
    zoom: number,
    coverage: string,
    pitch = 0,
  ) {
    await page.evaluate(
      ([c, z, p]) => window.__ubacMap?.jumpTo({ center: c, zoom: z, pitch: p, bearing: 0 }),
      [center, zoom, pitch] as const,
    )
    await expect(legend(page)).toHaveAttribute('data-coverage', coverage, { timeout: 30_000 })
  }

  test.beforeEach(async ({ page }) => {
    // As the other slope tests: a cold page load plus terrain can take most of the default 30 s.
    test.setTimeout(90_000)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await pickView(page, 'Slope')
    await expect(legend(page)).toBeVisible()
  })

  test('does not show inside coverage, at the Aneto', async ({ page }) => {
    const { problems } = watch(page)
    await viewAt(page, ANETO_TILE, 15, 'covered')
    await expect(message(page)).toHaveCount(0)
    expect(realErrors(problems)).toEqual([])
  })

  test('shows outside coverage, in Chamonix, and the layer paints nothing', async ({ page }) => {
    const { problems } = watch(page)
    await showSlope(page)
    await jumpAndWaitForTiles(page, CHAMONIX, 12)
    await expect(legend(page)).toHaveAttribute('data-coverage', 'outside', { timeout: 30_000 })
    await expect(message(page)).toBeVisible()
    expect(realErrors(await page.evaluate(() => window.__mapErrors))).toEqual([])
    expect(realErrors(problems)).toEqual([])
  })

  test('shows when a corner of the view is outside the fixture tiles', async ({ page }) => {
    // At z13 the view is wider and taller than the Aneto tile, and the rows above and below
    // are not in the fixture: the centre has data, the corners do not.
    await viewAt(page, ANETO_TILE, 13, 'outside')
    await expect(message(page)).toBeVisible()
    // One move back inside clears it: the check above could not pass by accident.
    await viewAt(page, ANETO_TILE, 15, 'covered')
    await expect(message(page)).toHaveCount(0)
  })

  test('shows at pitch 80 looking out from the edge of the fixture, with the sky showing', async ({
    page,
  }) => {
    // The fixture holds the Aneto tile alone: every neighbour is missing. At z16 the centre, the
    // four corners and the ground behind the camera are all inside it, a quarter tile from its
    // north edge; the far ground, up to the horizon, is not. A top corner above the horizon
    // unprojects to a point behind the camera, which is inside the tile and, sampled as it was,
    // hid the message over blank ground.
    await viewAt(page, tileCentre(4110, 3020.75), 16, 'outside', 80)
    expect(await page.evaluate(() => window.__ubacMap?.getPitch())).toBe(80)
    await expect(message(page)).toBeVisible()
  })

  test('does not show on the all-flat Tarbes tile: no slope is not no data', async ({ page }) => {
    await viewAt(page, TARBES_TILE, 15, 'covered')
    await expect(message(page)).toHaveCount(0)
  })

  test('does not show below Zmin, where the layer is hidden', async ({ page }) => {
    await viewAt(page, CHAMONIX, 9, 'zoomed-out')
    await expect(message(page)).toHaveCount(0)
  })

  test('message matches the visual baseline', async ({ page }) => {
    // The shot hides the canvas. With the Mapterhorn mock routed, every terrain request goes
    // through Playwright uncached, and on the Linux runner the page drawing Chamonix could not
    // produce a screenshot within 15 s (traces, 2026-12-19). The map has nothing to show here.
    await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) => route.abort())
    await viewAt(page, CHAMONIX, 12, 'outside')
    // What is left of the terrain still keeps a runner without a GPU from taking the picture.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const map = window.__ubacMap
          if (!map) throw new Error('map is not exposed')
          map.setTerrain(null)
          for (const { id } of map.getStyle().layers) {
            if (id !== 'slope') map.setLayoutProperty(id, 'visibility', 'none')
          }
          map.once('idle', () => resolve())
          map.triggerRepaint()
        }),
    )
    await expect(legend(page)).toHaveScreenshot('coverage-message.png', {
      timeout: 60_000,
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
