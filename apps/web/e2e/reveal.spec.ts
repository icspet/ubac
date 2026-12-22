import { expect, type Page, test } from '@playwright/test'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'

/** The colours of a view come all at once (spec 009). */

// Inside the Aneto tiles of the slope fixture, so that the legend settles on "covered".
const ANETO = '#15/42.6314/0.6563'

/** Holds the slope archive back until `open` is called. */
async function holdSlope(page: Page) {
  let open = () => {}
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  await page.route('**/slope-data/**', async (route) => {
    await gate
    // The page may be gone by the time a request that was never opened is let through.
    await route.continue().catch(() => {})
  })
  return () => open()
}

async function start(page: Page, hash = ANETO) {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** 0 while the colours are held; undefined once they show. */
const opacity = (page: Page) =>
  page.evaluate(() => window.__ubacMap?.getPaintProperty('slope', 'raster-opacity'))
const fade = (page: Page) =>
  page.evaluate(
    () =>
      (
        window.__ubacMap?.getPaintProperty('slope', 'raster-opacity-transition') as
          | { duration: number }
          | undefined
      )?.duration,
  )
const loading = (page: Page) => page.locator('.legend__loading')

test.describe.configure({ timeout: 90_000 })

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
  await mockDem(page)
})

test.describe('colours come all at once', () => {
  test('are held while tiles are missing, and the legend says so without moving', async ({
    page,
  }) => {
    const open = await holdSlope(page)
    await start(page)
    await pickView(page, 'Slope')
    await expect(loading(page)).toHaveText('Loading colours')
    expect(await opacity(page)).toBe(0)

    // Taking the words away must not move anything else in the legend.
    const boxes = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.legend, .legend *:not(.legend__loading)')].map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return [el.className, x, y, width, height].join(' ')
        }),
      )
    const withWords = await boxes()
    await loading(page).evaluate((el) => {
      el.textContent = ''
    })
    expect(await boxes()).toEqual(withWords)

    open()
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    await expect(loading(page)).toHaveText('')
    expect(await fade(page)).toBe(300)
  })

  test('show what there is after a limit, and the legend goes on saying it', async ({ page }) => {
    await holdSlope(page)
    await start(page)
    await pickView(page, 'Slope')
    expect(await opacity(page)).toBe(0)
    await expect.poll(() => opacity(page), { timeout: 20_000 }).toBeUndefined()
    await expect(loading(page)).toHaveText('Loading colours')
  })

  test('are held during a region flight, and a hand on the map hides nothing', async ({ page }) => {
    await start(page, '')
    await pickView(page, 'Slope')
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    await page.locator('.segmented label', { hasText: 'Pyrenees' }).click()
    expect(await opacity(page)).toBe(0)
    await expect(loading(page)).toHaveText('Loading colours')
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()

    const canvas = page.locator('.maplibregl-canvas')
    const box = await canvas.boundingBox()
    if (!box) throw new Error('no canvas')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 3, { steps: 5 })
    expect(await opacity(page)).toBeUndefined()
    await page.mouse.up()
  })

  test('come without a fade under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await start(page)
    await pickView(page, 'Slope')
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    expect(await fade(page)).toBe(0)
  })
})

const hillshadeTiles = (page: Page) =>
  page.evaluate(() => {
    const size = (id: string) =>
      (window.__ubacMap?.getSource(id) as unknown as { tileSize: number }).tileSize
    return [size('ubac-dem-hillshade'), size('ubac-dem')]
  })

test.describe('sharper relief on a dense screen', () => {
  test.use({ deviceScaleFactor: 2 })

  test('draws the shading one level finer, except on a phone', async ({ page, isMobile }) => {
    await start(page)
    expect(await hillshadeTiles(page)).toEqual([isMobile ? 512 : 256, 512])
  })
})

test('a screen with one pixel per CSS pixel keeps the shading as it was', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the phone profile is a dense screen')
  await start(page)
  expect(await hillshadeTiles(page)).toEqual([512, 512])
})
