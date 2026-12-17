import { expect, test } from '@playwright/test'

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

  test('loads slope tiles at zoom 8 to 16 without console errors', async ({ page }) => {
    test.setTimeout(120_000)
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error') problems.push(msg.text())
    })

    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()

    for (const zoom of [8, 12, 16]) {
      // Aneto, Pyrenees. Zoom 16 is above the DEM archive max (12), so it exercises overzoom.
      await page.evaluate(
        async ({ zoom }) => {
          const map = window.__ubacMap
          if (!map) throw new Error('map is not exposed')
          map.setLayoutProperty('slope', 'visibility', 'visible')
          map.jumpTo({ center: [0.6563, 42.6314], zoom, pitch: 60 })
          await new Promise<void>((resolve) => {
            const check = () => {
              if (map.isSourceLoaded('ubac-slope') && map.areTilesLoaded()) resolve()
              else map.once('idle', check)
            }
            check()
          })
        },
        { zoom },
      )
    }

    const state = await page.evaluate(() => ({
      visibility: window.__ubacMap?.getLayoutProperty('slope', 'visibility'),
      loaded: window.__ubacMap?.isSourceLoaded('ubac-slope'),
    }))
    expect(state).toEqual({ visibility: 'visible', loaded: true })
    expect(problems).toEqual([])
  })
})
