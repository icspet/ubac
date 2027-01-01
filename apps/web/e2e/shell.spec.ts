import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

const MIN_ZOOM = 5

/** The camera once the map is ready: is it moving, and where is it. */
function camera(page: Page) {
  return page.evaluate(() => {
    const map = window.__ubacMap
    return {
      moving: map?.isMoving() ?? true,
      zoom: map?.getZoom() ?? Number.NaN,
      lng: map?.getCenter().lng ?? Number.NaN,
      lat: map?.getCenter().lat ?? Number.NaN,
    }
  })
}

function mapZoom(page: Page): Promise<number> {
  return page.evaluate(() => window.__ubacMap?.getZoom() ?? Number.NaN)
}

/** Zoom level written in the `#zoom/lat/lng` hash that MapLibre keeps in sync. */
async function hashZoom(page: Page): Promise<number> {
  const hash = await page.evaluate(() => window.location.hash)
  return Number(/^#([\d.]+)\//.exec(hash)?.[1])
}

test.describe('app shell', () => {
  test('loads the map without script errors', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))

    await page.goto('/')
    await expect(page.getByRole('region', { name: '3D map' })).toBeVisible()
    await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible()
    await page.locator('[data-map-ready]').waitFor()
    expect(errors).toEqual([])
  })

  test('switches zone from the segmented control', {
    tag: '@computer-size',
  }, async ({ page }) => {
    await page.goto('/')
    await page.getByRole('radio', { name: 'Pyrenees' }).check({ force: true })
    await expect(page.getByRole('radio', { name: 'Pyrenees' })).toBeChecked()
  })

  test('stops zooming out at the minimum zoom', { tag: '@chromium-phone' }, async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    // The Europe view opens at z5.2. One wheel step and one press of "-" ask for well below z5.
    const box = await page.getByRole('region', { name: '3D map' }).boundingBox()
    if (!box) throw new Error('map region has no box')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 600)
    await page.locator('canvas.maplibregl-canvas').press('Minus')
    // Two decimals: over the relief the camera can settle a thousandth of a level above the limit.
    await expect.poll(() => mapZoom(page), { timeout: 60_000 }).toBeCloseTo(MIN_ZOOM, 2)
    // A camera move asking for less is held at the minimum too.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 1 }))
    expect(await mapZoom(page)).toBeCloseTo(MIN_ZOOM, 2)
  })

  test('clamps a deep link below the minimum zoom', async ({ page }) => {
    await page.goto('/#2/0/0')
    await page.locator('[data-map-ready]').waitFor()
    // The link keeps its place: no fly to the Europe view is under way.
    const view = await camera(page)
    expect(view.moving).toBe(false)
    expect(view.zoom).toBeCloseTo(MIN_ZOOM, 5)
    expect(view.lng).toBeCloseTo(0, 1)
    expect(view.lat).toBeCloseTo(0, 1)
    await expect.poll(() => hashZoom(page)).toBeCloseTo(MIN_ZOOM, 2)
    // A link edited while the app is open is clamped the same way.
    await page.evaluate(() => {
      window.location.hash = '#3/42.6/1.5'
    })
    await expect
      .poll(() => page.evaluate(() => window.__ubacMap?.getCenter().lat))
      .toBeCloseTo(42.6, 1)
    expect(await mapZoom(page)).toBeCloseTo(MIN_ZOOM, 2)
  })

  test('keeps a deep link above the minimum zoom', async ({ page }) => {
    await page.goto('/#10/42.6/1.5')
    await page.locator('[data-map-ready]').waitFor()
    const view = await camera(page)
    expect(view.moving).toBe(false)
    expect(view.zoom).toBeCloseTo(10, 5)
    expect(view.lng).toBeCloseTo(1.5, 3)
    expect(view.lat).toBeCloseTo(42.6, 3)
  })

  test('chrome matches the visual baseline', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    // The map itself depends on remote tiles; compare only the chrome around it.
    await expect(page).toHaveScreenshot('shell.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
