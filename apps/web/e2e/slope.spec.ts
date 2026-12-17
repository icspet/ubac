import { expect, test } from '@playwright/test'
import { realErrors } from './known-errors'

declare global {
  interface Window {
    __slopeTiles?: number
    __mapErrors?: string[]
  }
}

// Tiles come from the remote Mapterhorn archive, so this needs network access like the rest.
test.describe('slope layer', () => {
  test('is hidden by default', async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    const visibility = await page.evaluate(() =>
      window.__ubacMap?.getLayoutProperty('slope', 'visibility'),
    )
    expect(visibility).toBe('none')
  })

  test('decodes slope tiles at zoom 8 to 16 without errors', async ({ page }, testInfo) => {
    // Heavy on tile decoding; the mobile project already loads slope tiles in layer-toggle.
    test.skip(testInfo.project.name === 'mobile', 'covered on desktop')
    test.setTimeout(180_000)
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(msg.text())
    })

    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()

    // MapLibre marks a failed tile as loaded for the source and reports the failure on the
    // map's error event, not the console. So count tiles that really decoded, and collect
    // map errors, instead of trusting isSourceLoaded.
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      window.__slopeTiles = 0
      window.__mapErrors = []
      map.on('sourcedata', (e) => {
        if (e.sourceId === 'ubac-slope' && e.tile?.state === 'loaded') {
          window.__slopeTiles = (window.__slopeTiles ?? 0) + 1
        }
      })
      map.on('error', (e) => window.__mapErrors?.push(String(e.error?.message ?? e.error)))
      map.setLayoutProperty('slope', 'visibility', 'visible')
    })

    for (const zoom of [8, 12, 16]) {
      // Aneto, Pyrenees. Zoom 16 is above the DEM archive max (12), so it exercises overzoom.
      await page.evaluate((z) => {
        window.__slopeTiles = 0
        window.__ubacMap?.jumpTo({ center: [0.6563, 42.6314], zoom: z, pitch: 60 })
      }, zoom)
      // One decoded tile per zoom proves the protocol ran. Waiting for every tile on screen
      // is too slow on CI runners, which render without a GPU.
      await page.waitForFunction(() => (window.__slopeTiles ?? 0) > 0, undefined, {
        timeout: 50_000,
      })
    }

    expect(realErrors(await page.evaluate(() => window.__mapErrors))).toEqual([])
    expect(realErrors(problems)).toEqual([])
  })
})
