import { fileURLToPath } from 'node:url'
import { expect, type Page, test } from '@playwright/test'

const MIN_ZOOM = 5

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

  test('switches zone from the segmented control', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('radio', { name: 'Pyrenees' }).check({ force: true })
    await expect(page.getByRole('radio', { name: 'Pyrenees' })).toBeChecked()
  })

  test('stops zooming out at the minimum zoom', async ({ page }) => {
    // Rendering terrain in software is slow when the slope and perf specs run alongside.
    test.setTimeout(90_000)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    // The Europe view opens at z5.2. One wheel step and one press of "-" ask for well below z5.
    const box = await page.getByRole('region', { name: '3D map' }).boundingBox()
    if (!box) throw new Error('map region has no box')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, 600)
    await page.locator('canvas.maplibregl-canvas').press('Minus')
    await expect.poll(() => mapZoom(page), { timeout: 60_000 }).toBeCloseTo(MIN_ZOOM, 5)
    // A camera move asking for less is held at the minimum too.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 1 }))
    expect(await mapZoom(page)).toBeCloseTo(MIN_ZOOM, 5)
  })

  test('clamps a deep link below the minimum zoom', async ({ page }) => {
    await page.goto('/#2/0/0')
    await page.locator('[data-map-ready]').waitFor()
    expect(await mapZoom(page)).toBeCloseTo(MIN_ZOOM, 5)
    await expect.poll(() => hashZoom(page)).toBeCloseTo(MIN_ZOOM, 2)
    // The link keeps its place: the opening view does not fly back to Europe.
    await page.waitForTimeout(3000)
    const center = await page.evaluate(() => window.__ubacMap?.getCenter().toArray())
    expect(center?.[0]).toBeCloseTo(0, 1)
    expect(center?.[1]).toBeCloseTo(0, 1)
    // A link edited while the app is open is clamped the same way.
    await page.evaluate(() => {
      window.location.hash = '#3/42.6/1.5'
    })
    await expect
      .poll(() => page.evaluate(() => window.__ubacMap?.getCenter().lat))
      .toBeCloseTo(42.6, 1)
    expect(await mapZoom(page)).toBeCloseTo(MIN_ZOOM, 5)
  })

  test('keeps a deep link above the minimum zoom', async ({ page }) => {
    await page.goto('/#10/42.6/1.5')
    await page.locator('[data-map-ready]').waitFor()
    await page.waitForTimeout(3000)
    expect(await mapZoom(page)).toBeCloseTo(10, 5)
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
