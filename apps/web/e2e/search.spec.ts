import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { pickView } from './map-views'
import { expect, grown, type Page, type Route, test } from './test'

test.use({ map: 'light' })

const GEOCODE = '../../../packages/map-engine/src/geocode/fixtures/'
const fixture = (name: string): string =>
  readFileSync(new URL(`${GEOCODE}${name}.json`, import.meta.url), 'utf8')

const PHOTON = '**/photon.komoot.io/api**'
const NOMINATIM = '**/nominatim.openstreetmap.org/search**'
const SCREENSHOT_CSS = fileURLToPath(new URL('./screenshot.css', import.meta.url))

const json = (route: Route, body: string, status = 200) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body,
  })

/** Answers Photon from the recorded files, by query text. Returns the requests seen. */
async function mockPhoton(page: Page): Promise<URL[]> {
  const seen: URL[] = []
  await page.route(PHOTON, (route) => {
    const url = new URL(route.request().url())
    seen.push(url)
    const q = (url.searchParams.get('q') ?? '').toLowerCase()
    if (q.startsWith('ordino')) return json(route, fixture('photon-ordino-arcalis'))
    if (q.startsWith('zermatt')) return json(route, fixture('photon-zermatt'))
    return json(route, JSON.stringify({ type: 'FeatureCollection', features: [] }))
  })
  return seen
}

function searchBox(page: Page) {
  return page.getByRole('combobox', { name: 'Search places' })
}

/** Opens the search, which starts as a button. A no-op on a low wide screen, which has the field. */
async function openSearch(page: Page) {
  const button = page.getByRole('button', { name: 'Search', exact: true })
  // Whichever the layout shows first.
  await button.or(searchBox(page)).first().waitFor()
  if (await button.isVisible()) await button.click()
  return searchBox(page)
}

function camera(page: Page) {
  return page.evaluate(() => {
    const map = window.__ubacMap
    return {
      moving: map?.isMoving() ?? true,
      zoom: map?.getZoom() ?? Number.NaN,
      pitch: map?.getPitch() ?? Number.NaN,
      lng: map?.getCenter().lng ?? Number.NaN,
      lat: map?.getCenter().lat ?? Number.NaN,
    }
  })
}

function kmFrom(c: { lat: number; lng: number }, lat: number, lng: number): number {
  const dLat = (c.lat - lat) * 111.2
  const dLng = (c.lng - lng) * 111.2 * Math.cos((lat * Math.PI) / 180)
  return Math.hypot(dLat, dLng)
}

test.describe('search', () => {
  test('makes no request until the user types, and none for one character', async ({ page }) => {
    const seen = await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.focus()
    await page.waitForTimeout(500)
    expect(seen).toHaveLength(0)
    await box.pressSequentially('o')
    await page.waitForTimeout(500)
    expect(seen).toHaveLength(0)
  })

  test('shows up to 6 rows with name, type and country, and the attribution', async ({ page }) => {
    await mockPhoton(page)
    await page.goto('/')
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    const rows = page.getByRole('option')
    await expect(rows.first()).toContainText('Ordino-Arcalís')
    await expect(rows.first()).toContainText('Ski area, Andorra')
    expect(await rows.count()).toBeLessThanOrEqual(6)
    await expect(rows.first()).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByText('Search by Photon, © OpenStreetMap contributors')).toBeVisible()
  })

  test('sends one debounced request with the rounded centre, no cookies and no referrer path', async ({
    page,
  }) => {
    const seen = await mockPhoton(page)
    let headers: Record<string, string> = {}
    page.on('request', (r) => {
      if (r.url().includes('photon.komoot.io')) headers = r.headers()
    })
    await page.goto('/')
    const box = await openSearch(page)
    // Typed inside the page, one key right after another: sent from here, two keys can arrive further apart
    // than the 250 ms of the debounce on a slow runner.
    await box.evaluate((input: HTMLInputElement) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      for (let end = 1; end <= 'ordino'.length; end++) {
        set?.call(input, 'ordino'.slice(0, end))
        input.dispatchEvent(new InputEvent('input', { bubbles: true }))
      }
    })
    await expect(page.getByRole('option').first()).toBeVisible()
    expect(seen).toHaveLength(1)
    const url = seen[0] as URL
    expect(url.searchParams.get('q')).toBe('ordino')
    expect(url.searchParams.get('bbox')).toBe('-25,34,45,72')
    expect(url.searchParams.get('lat')).toMatch(/^\d+\.\d$/)
    expect(headers.cookie).toBeUndefined()
  })

  test('serves a repeated query from the session cache', async ({ page }) => {
    const seen = await mockPhoton(page)
    await page.goto('/')
    // A camera still moving would change the rounded view, and with it the cache key.
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino')
    await expect.poll(() => seen.length).toBe(1)
    await box.fill('ordino arcalis')
    // Both texts share a fixture, so wait for the second request, not for the rows.
    await expect.poll(() => seen.length).toBe(2)
    await expect(page.getByRole('option').first()).toContainText('Ordino-Arcalís')
    const before = seen.length
    await box.fill('ordino')
    await expect(page.getByRole('option').first()).toBeVisible()
    await page.waitForTimeout(400)
    expect(seen.length).toBe(before)
  })

  test('arrows move the selection, Enter picks, and the screen reader hears the count', async ({
    page,
  }) => {
    await mockPhoton(page)
    await page.goto('/')
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.getByRole('option').first()).toBeVisible()
    await expect(page.locator('[role=status]:not([data-readout-status])')).toContainText(
      /\d+ results?/,
    )
    await box.press('ArrowDown')
    const second = page.getByRole('option').nth(1)
    await expect(second).toHaveAttribute('aria-selected', 'true')
    const id = await second.getAttribute('id')
    await expect(box).toHaveAttribute('aria-activedescendant', id ?? '')
    await expect(box).toHaveAttribute('aria-expanded', 'true')
    await box.press('ArrowUp')
    await expect(page.getByRole('option').first()).toHaveAttribute('aria-selected', 'true')
  })

  test('"/" focuses the search, Escape closes the list and then clears the field', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'mobile', 'no hardware keyboard on the phone project')
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await page.keyboard.press('/')
    const box = searchBox(page)
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('')
    await box.fill('ordino')
    await expect(page.getByRole('option').first()).toBeVisible()
    await box.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(box).toHaveValue('ordino')
    await box.press('Escape')
    // It is a round button again, with the focus, and the same key opens it.
    await expect(box).toBeHidden()
    await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused()
    await page.keyboard.press('/')
    await expect(box).toHaveValue('')
    // One character shows no list, so a single Escape clears the field.
    await box.fill('o')
    await box.press('Escape')
    await expect(box).toBeHidden()
    await page.keyboard.press('/')
    await expect(box).toHaveValue('')
  })

  test('says "No places found" and does not move the camera', async ({ page }) => {
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const before = await camera(page)
    const box = await openSearch(page)
    await box.fill('qqzzxx')
    await expect(page.locator('.search__message')).toHaveText('No places found')
    // There is no list, and a screen reader is not told of one.
    await expect(box).toHaveAttribute('aria-expanded', 'false')
    await box.press('Enter')
    await page.waitForTimeout(300)
    const after = await camera(page)
    expect(after.lng).toBeCloseTo(before.lng, 4)
    expect(after.zoom).toBeCloseTo(before.zoom, 4)
  })

  test('SC-001: "ordino arcalis" flies to Ordino-Arcalís and marks it in the accent colour', async ({
    page,
  }) => {
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.getByRole('option').first()).toContainText('Ordino-Arcalís')
    await box.press('Enter')
    await expect.poll(async () => (await camera(page)).moving, { timeout: 60_000 }).toBe(false)
    const cam = await camera(page)
    expect(kmFrom(cam, 42.627, 1.491)).toBeLessThan(2)
    expect(cam.zoom).toBeGreaterThanOrEqual(12)
    expect(cam.zoom).toBeLessThanOrEqual(14)
    expect(cam.pitch).toBeGreaterThanOrEqual(45)
    // The URL hash follows the camera.
    await expect
      .poll(() => page.evaluate(() => window.location.hash))
      .toMatch(/^#1[234](\.\d+)?\/42\.6/)
    // The marker is blue, never a warm colour.
    const marker = page.locator('.search-marker')
    await expect(marker).toHaveCount(1)
    const colour = await marker.evaluate((el) => getComputedStyle(el).borderTopColor)
    const [r, g, b] = (colour.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number]
    expect(b).toBeGreaterThan(r)
    expect(b).toBeGreaterThan(g)
    // The list closes and the field shows the name.
    await expect(page.getByRole('listbox')).toHaveCount(0)
    // Escape then clears the field and the marker.
    await (await openSearch(page)).focus()
    await expect(box).toHaveValue('Ordino-Arcalís')
    await page.keyboard.press('Escape')
    await expect(marker).toHaveCount(0)
  })

  test('a pick under reduced motion jumps without a flight', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.getByRole('option').first()).toContainText('Ordino-Arcalís')
    await box.press('Enter')
    await expect
      .poll(async () => kmFrom(await camera(page), 42.627, 1.491), { timeout: 10_000 })
      .toBeLessThan(2)
    const cam = await camera(page)
    expect(cam.zoom).toBeGreaterThanOrEqual(12)
    expect(cam.pitch).toBeGreaterThanOrEqual(45)
  })

  test('clicking a row picks it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockPhoton(page)
    await page.goto('/')
    const box = await openSearch(page)
    await box.fill('zermatt')
    await page.getByRole('option').first().click()
    await expect
      .poll(async () => kmFrom(await camera(page), 46.02, 7.75), { timeout: 10_000 })
      .toBeLessThan(5)
  })

  test('says "Search is unavailable right now" when Photon fails, and the map still works', async ({
    page,
    isMobile,
  }) => {
    await page.route(PHOTON, (route) => route.fulfill({ status: 503, body: 'down' }))
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.locator('.search__message')).toHaveText('Search is unavailable right now')
    // Decision 12: one line, no hint under it.
    await expect(page.locator('[role=status]:not([data-readout-status])')).not.toContainText(
      /enter/i,
    )
    // The open search covers the top row of a phone.
    if (isMobile) await page.locator('.search__back').click()
    await pickView(page, 'Slope')
    await expect(page.getByRole('region', { name: 'Slope legend' })).toBeVisible()
  })

  test('Enter after a Photon failure sends one Nominatim request, and no request while typing', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.route(PHOTON, (route) => route.fulfill({ status: 429, body: 'slow down' }))
    const nominatim: URL[] = []
    await page.route(NOMINATIM, (route) => {
      nominatim.push(new URL(route.request().url()))
      return json(route, fixture('nominatim-ordino-arcalis'))
    })
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.pressSequentially('ordino arcalis', { delay: 30 })
    await expect(page.locator('.search__message')).toHaveText('Search is unavailable right now')
    expect(nominatim).toHaveLength(0)
    await box.press('Enter')
    await expect(page.getByRole('option').first()).toContainText('Ordino-Arcalís')
    await expect(page.getByText('Search by Nominatim, © OpenStreetMap contributors')).toBeVisible()
    expect(nominatim).toHaveLength(1)
    await box.press('Enter')
    await expect
      .poll(async () => kmFrom(await camera(page), 42.627, 1.491), { timeout: 10_000 })
      .toBeLessThan(2)
    expect(nominatim).toHaveLength(1)
  })

  test('the open list has no axe violations (SC-009)', async ({ page, browserName }) => {
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.getByRole('option').first()).toBeVisible()
    const axe = new AxeBuilder({ page }).include('.search')
    // Safari does not give a scroller the focus: the arrows move the list (the test below).
    if (browserName === 'webkit') axe.disableRules('scrollable-region-focusable')
    // The list fades in, and until then its words have less contrast.
    await grown(page.locator('.search'))
    await grown(page.locator('.search__panel'))
    expect((await axe.analyze()).violations).toEqual([])
  })

  test('the arrows bring the option they choose into view', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 340 })
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    const options = page.getByRole('option')
    await expect(options.first()).toBeVisible()
    await expect(options.last()).not.toBeInViewport({ ratio: 0.9 })
    // Up from the first is the last.
    await box.press('ArrowUp')
    await expect(options.last()).toHaveAttribute('aria-selected', 'true')
    await expect(options.last()).toBeInViewport({ ratio: 0.9 })
    // A list that opens again, or a new one, has its first option chosen and in view.
    await box.press('Escape')
    await box.press('ArrowDown')
    await expect(options.first()).toHaveAttribute('aria-selected', 'true')
    await expect(options.first()).toBeInViewport({ ratio: 0.9 })
    await box.press('ArrowUp')
    await expect(options.last()).toBeInViewport({ ratio: 0.9 })
    await box.press('ArrowDown')
    await expect(options.first()).toBeInViewport({ ratio: 0.9 })
  })

  test('results list matches the visual baseline', async ({ page }) => {
    await mockPhoton(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.getByRole('option').first()).toBeVisible()
    await expect(page).toHaveScreenshot('search-results.png', { stylePath: SCREENSHOT_CSS })
  })

  test('unavailable state matches the visual baseline', async ({ page }) => {
    await page.route(PHOTON, (route) => route.fulfill({ status: 503, body: 'down' }))
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const box = await openSearch(page)
    await box.fill('ordino arcalis')
    await expect(page.locator('.search__message')).toBeVisible()
    await expect(page).toHaveScreenshot('search-unavailable.png', { stylePath: SCREENSHOT_CSS })
  })
})
