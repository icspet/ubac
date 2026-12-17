import { fileURLToPath } from 'node:url'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { realErrors } from './known-errors'

// Aneto, Pyrenees (3,404 m), and open Pacific, where the Mapterhorn archive has no tile.
const ANETO: View = { center: [0.6563, 42.6314], zoom: 12, pitch: 60 }
const OPEN_PACIFIC: View = { center: [-150, 3], zoom: 8, pitch: 0 }

// Open Atlantic: the archive holds a flat sea-level tile there, so the card and what sits
// behind it are the same on every run.
const OPEN_ATLANTIC: View = { center: [-30, 40], zoom: 8, pitch: 0 }

interface View {
  center: [number, number]
  zoom: number
  pitch: number
}

/**
 * The app flies to the Europe view on load, which would move the map under a tap, so jump to
 * the view and wait until the terrain under the centre has loaded at full detail (a tap on a pitched
 * map resolves to the wrong point while only coarse terrain is there).
 */
async function openAt(page: Page, view: View) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  // Idle means every tile for the view is loaded and drawn, so the next tap is resolved
  // against the finished terrain and not a frame from before it arrived.
  await page.evaluate(
    (v) =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.jumpTo(v)
        map.once('idle', () => resolve())
      }),
    view,
  )
  if (view.pitch > 0) {
    await page.waitForFunction(
      () => {
        const map = window.__ubacMap
        return Boolean(map && (map.queryTerrainElevation(map.getCenter()) ?? 0) > 3250)
      },
      undefined,
      { timeout: 45_000 },
    )
  }
}

/** Screen position of the map centre, where the hash puts the point we want. */
async function mapCentre(page: Page) {
  const box = await page.locator('.map').boundingBox()
  if (!box) throw new Error('map has no box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function tap(page: Page, at: { x: number; y: number }) {
  if (test.info().project.name === 'mobile') await page.touchscreen.tap(at.x, at.y)
  else await page.mouse.click(at.x, at.y)
}

const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })

async function expectCardClearOf(readout: Locator, at: { x: number; y: number }) {
  const box = await readout.boundingBox()
  if (!box) throw new Error('card has no box')
  const covers =
    at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height
  expect(covers, `card ${JSON.stringify(box)} covers ${JSON.stringify(at)}`).toBe(false)
}

test.describe('point readout', () => {
  test.setTimeout(90_000)

  test('tap shows elevation and slope in mono, beside the point', async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(msg.text())
    })
    await openAt(page, ANETO)
    const at = await mapCentre(page)
    await tap(page, at)

    const readout = card(page)
    await expect(readout).toBeVisible({ timeout: 45_000 })
    const elevation = readout.locator('dd').nth(0)
    const slope = readout.locator('dd').nth(1)
    await expect(elevation).toHaveText(/^[\d,]+ m$/)
    await expect(slope).toHaveText(/^\d+\.\d°$/)
    const metres = Number((await elevation.innerText()).replace(/[^\d]/g, ''))
    expect(metres).toBeGreaterThan(3250)
    expect(metres).toBeLessThan(3450)
    for (const figure of [elevation, slope]) {
      const style = await figure.evaluate((el) => {
        const s = getComputedStyle(el)
        return { family: s.fontFamily, numeric: s.fontVariantNumeric }
      })
      expect(style.family).toContain('Mono')
      expect(style.numeric).toContain('tabular-nums')
    }
    await expectCardClearOf(readout, at)
    expect(realErrors(problems)).toEqual([])
  })

  test('close button and Escape dismiss it', async ({ page }) => {
    await openAt(page, ANETO)
    const at = await mapCentre(page)
    await tap(page, at)
    await expect(card(page)).toBeVisible({ timeout: 45_000 })

    const close = page.getByRole('button', { name: 'Close point readout' })
    // Layout size, not the bounding box: the card is still scaling in.
    const size = await close.evaluate((el) => [el.clientWidth, el.clientHeight])
    expect(size[0]).toBeGreaterThanOrEqual(48)
    expect(size[1]).toBeGreaterThanOrEqual(48)
    await close.click()
    await expect(card(page)).toHaveCount(0)

    await tap(page, at)
    await expect(card(page)).toBeVisible({ timeout: 45_000 })
    await page.keyboard.press('Escape')
    await expect(card(page)).toHaveCount(0)
  })

  test('a point with no elevation data says so and shows no figures', async ({ page }) => {
    await openAt(page, OPEN_PACIFIC)
    const at = await mapCentre(page)
    await tap(page, at)

    const readout = card(page)
    await expect(readout).toContainText('No data', { timeout: 45_000 })
    await expect(readout.locator('dd')).toHaveCount(0)
    await expect(readout).not.toContainText(/\d/)
    await expectCardClearOf(readout, at)
  })

  test('hover previews a point on a mouse, and panning still works', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'touch has no hover')
    await openAt(page, ANETO)
    const at = await mapCentre(page)
    await page.mouse.move(at.x, at.y)
    await page.mouse.move(at.x + 3, at.y + 3)
    await expect(card(page)).toBeVisible({ timeout: 45_000 })
    // A preview has no close button; it goes when the pointer leaves the map.
    await expect(page.getByRole('button', { name: 'Close point readout' })).toHaveCount(0)

    const before = await page.evaluate(() => window.__ubacMap?.getCenter().lng)
    await page.mouse.down()
    await page.mouse.move(at.x + 120, at.y + 40, { steps: 6 })
    await page.mouse.up()
    const after = await page.evaluate(() => window.__ubacMap?.getCenter().lng)
    expect(after).not.toBe(before)
    await expect(card(page)).toHaveCount(0)
  })

  test('card matches the visual baseline', async ({ page }) => {
    await openAt(page, OPEN_ATLANTIC)
    await tap(page, await mapCentre(page))
    const readout = card(page)
    await expect(readout.locator('dd').first()).toBeVisible({ timeout: 45_000 })
    await expect(readout).toHaveScreenshot('card.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
