import { fileURLToPath } from 'node:url'
import { isMissingArchive, realErrors } from './known-errors'
import { pickView, viewPicker } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'
import { expect, test } from './test'

test.use({ map: 'real' })

declare global {
  interface Window {
    __slopeTiles?: number
  }
}

const slopeVisibility = (page: import('@playwright/test').Page) =>
  page.evaluate(() => window.__ubacMap?.getLayoutProperty('slope', 'visibility'))

// The legend reads Mapterhorn's coverage and attribution: a fixed answer keeps its size steady.
test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test.describe('slope view and legend', () => {
  test('is off by default, with no legend', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
    await expect(page.getByRole('region', { name: 'Slope legend' })).toHaveCount(0)
    expect(await slopeVisibility(page)).toBe('none')
  })

  test('on shows the layer and the legend, off hides both', async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      // The pitched view reaches regions the fixture has no archive for.
      if (msg.type() === 'error' && !isMissingArchive(msg)) problems.push(msg.text())
    })

    // Aneto at z11: above Zmin, where the fixture archive (playwright.config.ts) has tiles.
    await page.goto('/#11/42.6314/0.6563/0/60')
    await page.locator('[data-map-ready]').waitFor()
    await page.evaluate(() => {
      window.__slopeTiles = 0
      window.__ubacMap?.on('sourcedata', (e) => {
        if (e.sourceId === 'ubac-slope' && e.tile?.state === 'loaded') {
          window.__slopeTiles = (window.__slopeTiles ?? 0) + 1
        }
      })
    })

    await pickView(page, 'Slope')
    expect(await slopeVisibility(page)).toBe('visible')

    const legend = page.getByRole('region', { name: 'Slope legend' })
    await expect(legend).toBeVisible()
    for (const label of ['30–35°', '35–40°', '40–45°', '45° and over']) {
      await expect(legend.getByText(label, { exact: true })).toBeVisible()
    }

    // One decoded tile proves the layer draws; every tile is too slow on GPU-less runners.
    await page.waitForFunction(() => (window.__slopeTiles ?? 0) > 0, undefined, {
      timeout: 50_000,
    })

    await pickView(page, 'Relief')
    await expect(legend).toHaveCount(0)
    expect(await slopeVisibility(page)).toBe('none')
    expect(realErrors(problems)).toEqual([])
  })

  test('legend names the source and says slope is not avalanche danger', async ({ page }) => {
    await page.goto('/')
    await pickView(page, 'Slope')
    const legend = page.getByRole('region', { name: 'Slope legend' })
    await expect(legend).toContainText('Mapterhorn')
    await expect(legend).toContainText('Slope is not avalanche danger.')
  })

  test('state persists across a reload', async ({ page }) => {
    await page.goto('/')
    await pickView(page, 'Slope')
    await page.reload()
    await page.locator('[data-map-ready]').waitFor()
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Slope')
    await expect(page.getByRole('region', { name: 'Slope legend' })).toBeVisible()
    expect(await slopeVisibility(page)).toBe('visible')

    await pickView(page, 'Relief')
    await page.reload()
    await page.locator('[data-map-ready]').waitFor()
    await expect(page.getByRole('region', { name: 'Slope legend' })).toHaveCount(0)
    expect(await slopeVisibility(page)).toBe('none')
  })

  // Issue #130: the grey shading is a hillshade, so with no data layer the legend says so.
  test('says the shading is relief while the layer is off, then gives way to the slope legend', async ({
    page,
  }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const note = page.getByRole('region', { name: 'Relief legend' })
    // The sheet of a phone has the name of the view with it.
    await expect(note).toContainText('Shading shows relief, not snow or aspect.')
    await pickView(page, 'Slope')
    await expect(page.getByRole('region', { name: 'Slope legend' })).toBeVisible()
    await expect(note).toHaveCount(0)
  })

  test('legend matches the visual baseline', async ({ page }) => {
    // The shot hides the canvas. With the Mapterhorn mock routed, every terrain request goes
    // through Playwright uncached, and on the Linux runner the page drawing it could not produce
    // a screenshot within 15 s (2026-12-19). The map has nothing to show here, so stop it.
    await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) => route.abort())
    await page.goto('/')
    await pickView(page, 'Slope')
    await page.locator('[data-map-ready]').waitFor()
    await expect(page).toHaveScreenshot('legend.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
