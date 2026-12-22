import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'
import { isMissingArchive, realErrors } from './known-errors'
import { pickView } from './map-views'
import { ANETO_COARSE, ANETO_COVERAGE, ANETO_VIEW, mockMapterhorn } from './mapterhorn-mock'

// T016 and T017: the legend says which elevation data the view stands on, how fine it is, and
// what the colours do and do not mean. The Mapterhorn coverage tiles and attribution.json are
// mocked with real tiles (mapterhorn-mock.ts); the slope tiles come from the fixture archive.

const legend = (page: Page) => page.getByRole('region', { name: 'Slope legend' })
const attribution = (page: Page) => page.locator('.maplibregl-ctrl-attrib')

/** Opens the legend where it starts collapsed (a phone). */
async function expand(page: Page) {
  const button = legend(page).getByRole('button', { name: 'Details' })
  if (await button.isVisible()) await button.click()
}

function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() !== 'error' || isMissingArchive(msg)) return
    // The mocked 503 of the failure tests is logged by the browser itself; it is the point of them.
    if (msg.text().includes('status of 503')) return
    problems.push(msg.text())
  })
  return problems
}

/** Opens the app at a view with the layer on. */
async function open(page: Page, [lng, lat]: [number, number], zoom: number) {
  await page.goto(`/#${zoom}/${lat}/${lng}/0/0`)
  await page.locator('[data-map-ready]').waitFor()
  await pickView(page, 'Slope')
  await expect(legend(page)).toBeVisible()
}

/**
 * For the legend shots. The legend does not read the DEM, and while the live terrain streams in
 * under it the Linux runner cannot shoot it twice within 15 s (2026-12-21).
 */
const withoutTerrain = (page: Page) =>
  // The planet and the regional archives the relief reads from z13; not `coverage.pmtiles`.
  page.route(/download\.mapterhorn\.com\/(planet|6-\d+-\d+)\.pmtiles$/, (route) => route.abort())

test.describe('legend source and notes', () => {
  test.beforeEach(() => {
    test.setTimeout(90_000)
  })

  test('names the finest source and its resolution, and credits it in the map attribution', async ({
    page,
  }) => {
    const problems = watch(page)
    await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Slope from Modelo Digital del Terreno - MDT02, 2 m')
    await expect(legend(page)).not.toContainText('Source unknown')
    // The map credits the source in view, with producer and licence, and Mapterhorn as before.
    await expect(attribution(page)).toContainText('scne.es')
    await expect(attribution(page)).toContainText('CC BY 4.0')
    await expect(attribution(page)).toContainText('Mapterhorn')
    expect(realErrors(problems)).toEqual([])
  })

  test('keeps the two fixed lines, and says slope is not avalanche danger', async ({ page }) => {
    await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Slope is not avalanche danger.')
    // Alex dropped the 7 m line on 2026-12-19 (FR-012).
    await expect(legend(page)).not.toContainText('stretches')
    await expect(legend(page)).toContainText('Elevation data: Mapterhorn.')
  })

  test('says the steepest class is painted while zoomed out, and only then', async ({ page }) => {
    await mockMapterhorn(page)
    const steepest =
      'Steepest class in each pixel when zoomed out, so steep ground can look larger.'
    await open(page, ANETO_VIEW, 12)
    await expect(legend(page)).toContainText(steepest)
    await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 16 }))
    await expect(legend(page)).not.toContainText(steepest)
  })

  const SHORT_FACES = 'Short steep faces can read flatter than they are.'

  // FR-012, changed 2026-12-21: card #128 measured the flattening on 2 m sources too.
  for (const [name, tiles] of [
    ['a 2 m source', [ANETO_COVERAGE]],
    ['the 30 m model', [ANETO_COARSE]],
  ] as const) {
    test(`says short steep faces can read flatter, with ${name}`, async ({ page }) => {
      await mockMapterhorn(page, { tiles: [...tiles] })
      await open(page, ANETO_VIEW, 16)
      await expand(page)
      await expect(legend(page)).toContainText('Slope from')
      await expect(legend(page)).toContainText(SHORT_FACES)
    })
  }

  test('links the avalanche bulletins of the European warning services', async ({ page }) => {
    await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 16)
    // Not opened: on a phone the link is reachable with the legend collapsed.
    const link = legend(page).getByRole('link', { name: 'Avalanche bulletins' })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('href', 'https://www.avalanches.org/')
  })

  test('collapses on a phone to the classes, the warnings and the link', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'the desktop legend is always open')
    await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 16)
    for (const label of ['30–35°', '35–40°', '40–45°', '45° and over']) {
      await expect(legend(page).getByText(label, { exact: true })).toBeVisible()
    }
    await expect(legend(page).getByText('Slope is not avalanche danger.')).toBeVisible()
    await expect(legend(page).getByText(SHORT_FACES)).toBeVisible()
    await expect(legend(page).getByText('Elevation data: Mapterhorn.')).toBeHidden()
    const button = legend(page).getByRole('button', { name: 'Details' })
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    const box = await button.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(48)
    expect(box?.width).toBeGreaterThanOrEqual(48)
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(legend(page).getByText(SHORT_FACES)).toBeVisible()
    await expect(legend(page)).toContainText('Elevation data: Mapterhorn.')
  })

  test('keeps the coverage status on screen while collapsed', async ({ page }) => {
    await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 8)
    await expect(legend(page).getByRole('status')).toHaveText('Zoom in to see slope')
    await expect(legend(page).getByRole('status')).toBeVisible()
  })

  test('says Source unknown, with the coarse warning, when attribution.json fails, and the layer still shows', async ({
    page,
  }) => {
    const problems = watch(page)
    await mockMapterhorn(page, { attribution: 'fail' })
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Source unknown')
    await expect(legend(page)).toContainText('can read flatter')
    await expect(legend(page)).toContainText('Elevation data: Mapterhorn.')
    await expect(attribution(page)).toContainText('Mapterhorn')
    expect(
      await page.evaluate(() => window.__ubacMap?.getLayoutProperty('slope', 'visibility')),
    ).toBe('visible')
    expect(realErrors(problems)).toEqual([])
  })

  test('says Source unknown when the coverage tiles fail', async ({ page }) => {
    await mockMapterhorn(page, { coverage: 'fail' })
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Source unknown')
  })

  test('says Source unknown where the coverage archive has no tile', async ({ page }) => {
    await mockMapterhorn(page, { tiles: [{ ...ANETO_COARSE, x: 1, y: 1 }] })
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Source unknown')
  })

  test('asks the next view again after a failure', async ({ page }) => {
    // First read fails, as a dropped connection would; the move below must read again.
    let failFirst = true
    await mockMapterhorn(page)
    await page.route('https://download.mapterhorn.com/attribution.json', async (route) => {
      if (failFirst) {
        failFirst = false
        return route.fulfill({
          status: 503,
          headers: { 'access-control-allow-origin': '*' },
          body: '',
        })
      }
      return route.fallback()
    })
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Source unknown')
    await page.evaluate(
      ([lng, lat]) => window.__ubacMap?.jumpTo({ center: [lng + 0.0001, lat] }),
      ANETO_VIEW,
    )
    await expect(legend(page)).toContainText('Slope from')
  })

  test('downloads attribution.json once per session', async ({ page }) => {
    const mock = await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Slope from')
    await page.evaluate(
      ([lng, lat]) => window.__ubacMap?.jumpTo({ center: [lng + 0.0002, lat] }),
      ANETO_VIEW,
    )
    await page.evaluate(
      ([lng, lat]) => window.__ubacMap?.jumpTo({ center: [lng - 0.0002, lat] }),
      ANETO_VIEW,
    )
    await expect(legend(page)).toContainText('Slope from')
    expect(mock.requests.attribution).toBe(1)
  })

  test('says Zoom in to see slope below Zmin, and asks Mapterhorn for nothing', async ({
    page,
  }) => {
    const mock = await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 8)
    await expect(legend(page)).toContainText('Zoom in to see slope')
    await expect(legend(page)).not.toContainText('Slope from')
    await expect(legend(page)).not.toContainText('Source unknown')
    await expect(legend(page)).not.toContainText('Steepest class')
    expect(mock.requests).toEqual({ attribution: 0, coverage: 0 })
    // Back above Zmin the message goes and the source appears.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 16 }))
    await expect(legend(page)).not.toContainText('Zoom in to see slope')
    await expect(legend(page)).toContainText('Slope from')
  })

  test('never uses a word that calls ground safe', async ({ page }) => {
    await mockMapterhorn(page, { tiles: [ANETO_COARSE] })
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Slope from')
    const text = (await legend(page).innerText()).toLowerCase()
    expect(text).not.toMatch(/\bsafe|safety|segur|risk-free|conservative/)
  })

  test('source line matches the visual baseline', async ({ page }) => {
    await withoutTerrain(page)
    await mockMapterhorn(page)
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Slope from')
    await expect(legend(page)).toHaveScreenshot('legend-source.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })

  test('unknown source matches the visual baseline', async ({ page }) => {
    await withoutTerrain(page)
    await mockMapterhorn(page, { coverage: 'fail' })
    await open(page, ANETO_VIEW, 16)
    await expect(legend(page)).toContainText('Source unknown')
    await expect(legend(page)).toHaveScreenshot('legend-unknown.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
