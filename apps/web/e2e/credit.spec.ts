import { expect, type Page, test } from '@playwright/test'
import { mockBulletin } from './bulletin-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'

// The credit shows in full when the map opens, then folds behind an "i" that is always there:
// https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
const text = (page: Page) => page.locator('.maplibregl-ctrl-attrib-inner')
const button = (page: Page) => page.locator('.maplibregl-ctrl-attrib-button')

async function open(page: Page) {
  await mockMapterhorn(page)
  await mockDem(page)
  await page.goto('/#12/42.6314/0.6564/0/45')
  await page.locator('[data-map-ready]').waitFor()
}

test.describe('map credit', () => {
  test.describe.configure({ timeout: 90_000 })

  test('shows without interaction, then folds by itself and leaves the "i"', async ({ page }) => {
    await open(page)
    await expect(text(page)).toBeVisible()
    await expect(text(page)).toContainText('© Mapterhorn')
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await expect(button(page)).toBeVisible()
  })

  test('hovering the "i" shows it, a click keeps it, leaving folds it', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a finger has no hover')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).hover()
    await expect(text(page)).toBeVisible()
    await button(page).click()
    await expect(text(page)).toBeVisible()
    // The pointer can reach the links.
    await text(page).getByRole('link').first().hover()
    await expect(text(page)).toBeVisible()
    await page.mouse.move(700, 450)
    await expect(text(page)).toBeHidden()
  })

  test('crossing it before its time does not fold it, dragging the map does', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'mouse')
    // The credit needs a loaded map to start its five seconds: hold the terrain back.
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await mockMapterhorn(page)
    await mockDem(page)
    await page.route('**/planet.pmtiles', async (route) => {
      await held
      await route.fallback()
    })
    await page.goto('/#12/42.6314/0.6564/0/45')
    await expect(text(page)).toBeVisible({ timeout: 30_000 })
    await button(page).hover()
    await page.mouse.move(700, 450)
    await expect(text(page)).toBeVisible()
    await page.mouse.down()
    await page.mouse.move(600, 400, { steps: 5 })
    await page.mouse.up()
    await expect(text(page)).toBeHidden({ timeout: 2_000 })
    release()
  })

  test('a click opens it when the map was used with the pointer on the "i"', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'mouse')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).hover()
    await page.locator('canvas.maplibregl-canvas').focus()
    await page.keyboard.press('ArrowRight')
    await expect(text(page)).toBeHidden()
    await button(page).click()
    await expect(text(page)).toBeVisible()
  })

  test('Enter on the "i" shows it and hides it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).focus()
    await page.keyboard.press('Enter')
    await expect(text(page)).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(text(page)).toBeHidden()
  })

  test('a tap on the "i" shows it, a tap on the map folds it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).tap()
    await expect(text(page)).toBeVisible()
    await page.touchscreen.tap(195, 450)
    await expect(text(page)).toBeHidden()
  })

  test('a new source in view does not unfold it', async ({ page }) => {
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await pickView(page, 'Slope')
    await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
    await expect(text(page)).toBeHidden()
  })

  for (const [width, height] of [
    [568, 320],
    [667, 375],
    [844, 340],
  ] as const) {
    for (const view of ['Slope', 'Elevation', 'Avalanche'] as const) {
      test(`open, it covers no control at ${width}x${height} in ${view}`, async ({
        page,
        isMobile,
      }) => {
        test.skip(!isMobile, 'phone layout')
        await page.setViewportSize({ width, height })
        if (view === 'Avalanche') await mockBulletin(page)
        await open(page)
        await expect(text(page)).toBeHidden({ timeout: 60_000 })
        await pickView(page, view)
        if (view === 'Slope') {
          await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
        }
        await button(page).tap()
        await expect(text(page)).toBeVisible()
        if (view === 'Avalanche') await expect(text(page)).toContainText('avalanche.report')
        const credit = await page.locator('.maplibregl-ctrl-attrib').boundingBox()
        if (!credit) throw new Error('the credit is not on screen')
        for (const selector of ['.legend', '.segmented', '.compass', '.chrome--top']) {
          const other = await page.locator(selector).boundingBox()
          if (!other) throw new Error(`${selector} is not on screen`)
          const covered =
            credit.x < other.x + other.width &&
            other.x < credit.x + credit.width &&
            credit.y < other.y + other.height &&
            other.y < credit.y + credit.height
          expect(covered, `over ${selector}: ${JSON.stringify([credit, other])}`).toBe(false)
        }
      })
    }
  }
})
