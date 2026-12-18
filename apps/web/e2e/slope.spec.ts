import { expect, type Page, test } from '@playwright/test'
import { realErrors } from './known-errors'

declare global {
  interface Window {
    __slopeTiles?: number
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
    if (msg.type() !== 'error') return
    // Chromium logs every 4xx response itself. A missing region archive is an expected 404
    // (the protocol reads it as "no data"), not an error of the app.
    const browser404 =
      msg.location().url.includes('/slope-data/') && msg.text().includes('status of 404')
    if (!browser404) problems.push(msg.text())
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
    window.__mapErrors = []
    // MapLibre marks a failed tile as loaded for the source and reports the failure on the
    // map's error event, not the console, so count loaded tiles and collect errors instead.
    map.on('sourcedata', (e) => {
      if (e.sourceId === 'ubac-slope' && e.tile?.state === 'loaded') {
        window.__slopeTiles = (window.__slopeTiles ?? 0) + 1
      }
    })
    map.on('error', (e) => window.__mapErrors?.push(String(e.error?.message ?? e.error)))
    map.setLayoutProperty('slope', 'visibility', 'visible')
  })
}

async function jumpAndWaitForTiles(page: Page, center: [number, number], zoom: number) {
  await page.evaluate(
    ([c, z]) => {
      window.__slopeTiles = 0
      window.__ubacMap?.jumpTo({ center: c, zoom: z, pitch: 0 })
    },
    [center, zoom] as const,
  )
  await page.waitForFunction(() => (window.__slopeTiles ?? 0) > 0, undefined, { timeout: 30_000 })
}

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
    await page.goto(`/#9/${ANETO[1]}/${ANETO[0]}`)
    await page.locator('[data-map-ready]').waitFor()
    await showSlope(page)
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const map = window.__ubacMap
          map?.triggerRepaint()
          map?.once('idle', () => resolve())
        }),
    )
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
