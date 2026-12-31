/** The sheet at the foot of a phone, with the legend and the texts of every view (spec 022). */
import { ON_ICE } from './glacier-mock'
import { pickView, VIEWS } from './map-views'
import { expect, frameDrawn, type Page, test } from './test'

test.use({ map: 'light' })

/** The filter has a panel of its own until it moves into the sheet. */
const SHEET_VIEWS = VIEWS.filter((view) => view !== 'Filter')
const PHONES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]
const ON_ICE_VIEW = `/#12/${ON_ICE[1]}/${ON_ICE[0]}/0/0`

const sheet = (page: Page) => page.locator('.view-sheet')
const handle = (page: Page) =>
  sheet(page).getByRole('button', { name: 'Change the height of the panel' })

async function open(page: Page, size = { width: 390, height: 844 }, path = '/') {
  await page.setViewportSize(size)
  await page.goto(path)
  await page.locator('[data-map-ready]').waitFor()
  await expect(sheet(page)).toBeVisible()
}

/** How much of the screen is under the top of the sheet, once it has stopped. */
const covered = (page: Page) =>
  sheet(page).evaluate(async (element) => {
    let last = Number.NaN
    let top = element.getBoundingClientRect().top
    for (let still = 0; still < 3; ) {
      await new Promise(requestAnimationFrame)
      last = top
      top = element.getBoundingClientRect().top
      still = Math.abs(top - last) < 0.1 ? still + 1 : 0
    }
    return window.innerHeight - top
  })

async function drag(page: Page, by: number, steps: number) {
  const box = await handle(page).boundingBox()
  if (!box) throw new Error('no handle')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, y + (by * i) / steps)
    await frameDrawn(page)
  }
}

/** Whether the middle of the element is in the window and nothing is over it. */
const inSight = (page: Page, selector: string) =>
  page.evaluate((query) => {
    const elements = [...document.querySelectorAll(query)]
    return (
      elements.length > 0 &&
      elements.every((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect()
        if (bottom > window.innerHeight || top < 0) return false
        const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
        return element.contains(hit)
      })
    )
  }, selector)

test.describe('the phone sheet', { tag: '@phone-size' }, () => {
  test('has every view at a low height that leaves the map', async ({ page }) => {
    await open(page)
    for (const view of SHEET_VIEWS) {
      await pickView(page, view)
      await expect(sheet(page)).toHaveAttribute('data-at', 'low')
      await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
      // SC-001.
      expect(await covered(page), view).toBeLessThanOrEqual(844 * 0.3)
    }
    await expect(page.getByRole('radio', { name: 'Europe' })).toHaveCount(0)
  })

  test('goes through three heights with its button and the arrow keys', async ({ page }) => {
    await open(page)
    const low = await covered(page)
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    const middle = await covered(page)
    expect(middle).toBeGreaterThan(low + 100)
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    expect(await covered(page)).toBeGreaterThan(middle + 100)
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    await handle(page).press('ArrowDown')
    await handle(page).press('ArrowDown')
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    expect(await covered(page)).toBeCloseTo(low, 0)
  })

  test('follows the finger, stops at the nearest height and never leaves', async ({ page }) => {
    await open(page)
    const low = await covered(page)
    await drag(page, -200, 8)
    // It moves with the finger before it is let go.
    expect((await covered(page)) - low).toBeGreaterThan(150)
    await page.waitForTimeout(150)
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')

    await handle(page).press('ArrowDown')
    await covered(page)
    await drag(page, 120, 6)
    const pulled = await covered(page)
    // It gives way a little.
    expect(low - pulled).toBeGreaterThan(5)
    expect(low - pulled).toBeLessThan(60)
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    expect(await covered(page)).toBeCloseTo(low, 0)
  })

  test('takes a flick further than the finger went', async ({ page }) => {
    await open(page)
    await covered(page)
    const box = await handle(page).boundingBox()
    if (!box) throw new Error('no handle')
    // Within one task of the page, so that a slow runner cannot turn a flick into a slow drag.
    await handle(page).evaluate((button, at) => {
      const fire = (type: string, target: EventTarget, y: number) =>
        target.dispatchEvent(
          new MouseEvent(type, { bubbles: true, button: 0, clientX: at.x, clientY: y }),
        )
      fire('mousedown', button, at.y)
      for (const by of [10, 40, 80]) {
        const until = performance.now() + 8
        while (performance.now() < until);
        fire('mousemove', window, at.y - by)
      }
      fire('mouseup', window, at.y - 80)
    }, box)
    await expect(sheet(page)).not.toHaveAttribute('data-at', 'low')
  })

  test('moves at once with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    const low = await covered(page)
    await handle(page).click()
    await frameDrawn(page)
    const atOnce = await sheet(page).evaluate((e) => innerHeight - e.getBoundingClientRect().top)
    expect(atOnce).toBeCloseTo(await covered(page), 0)
    expect(atOnce).toBeGreaterThan(low + 100)
    await handle(page).press('ArrowDown')
    await drag(page, -100, 4)
    expect((await covered(page)) - low).toBeGreaterThan(80)
    await page.mouse.up()
  })

  test('keeps the scale and the "i" still, and covers them as it rises', async ({ page }) => {
    await open(page)
    const corner = page.locator('.maplibregl-ctrl-bottom-right')
    const scale = corner.locator('.map-scale')
    const info = corner.locator('.maplibregl-ctrl-attrib-button')
    await expect(scale).toBeVisible()
    await covered(page)
    const before = [await scale.boundingBox(), await info.boundingBox()]
    expect(await inSight(page, '.maplibregl-ctrl-attrib-button')).toBe(true)
    // Just over the sheet, and the scale just left of the "i".
    const top = await sheet(page).evaluate((e) => e.getBoundingClientRect().top)
    expect((before[1]?.y ?? 0) + (before[1]?.height ?? 0)).toBeLessThanOrEqual(top)
    expect(before[0]?.x ?? 0).toBeLessThan(before[1]?.x ?? 0)

    await handle(page).click()
    await covered(page)
    expect([await scale.boundingBox(), await info.boundingBox()]).toEqual(before)
    expect(await inSight(page, '.maplibregl-ctrl-attrib-button')).toBe(false)
  })

  test('goes down on a press on the map, and keeps the point readout', async ({ page }) => {
    await open(page)
    await handle(page).click()
    await covered(page)
    await page.mouse.click(120, 260)
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    await expect(page.getByRole('button', { name: 'Close point readout' })).toBeVisible()
  })

  test('keeps its height in another view, but for the full one', async ({ page }) => {
    await open(page)
    await handle(page).click()
    await pickView(page, 'Slope')
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await handle(page).press('ArrowUp')
    await covered(page)
    // The sheet is over the top row.
    await handle(page).press('ArrowDown')
    await handle(page).press('ArrowUp')
    await page.keyboard.press('Shift+Tab')
    await page.evaluate(() => {
      const picker = document.querySelector<HTMLElement>('.chrome--top button')
      picker?.click()
    })
    await page.getByRole('button', { name: 'Elevation', exact: true }).click()
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
  })

  test('scrolls only at the full height, and goes down from the top of its words', async ({
    page,
  }) => {
    await open(page, { width: 320, height: 568 })
    await pickView(page, 'Slope')
    const body = sheet(page).locator('.view-sheet__body')
    await expect(body).toHaveCSS('overflow-y', 'hidden')
    await handle(page).press('ArrowUp')
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    await expect(body).toHaveCSS('overflow-y', 'auto')
    await expect(body).toHaveCSS('scrollbar-width', 'none')
    await expect(sheet(page).getByRole('link', { name: 'Avalanche bulletins' })).toBeVisible()
  })

  for (const size of PHONES) {
    test(`shows the warnings at the low height at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await open(page, size, ON_ICE_VIEW)
      for (const view of SHEET_VIEWS) {
        await pickView(page, view)
        await expect(sheet(page).locator('.glacier-note'), view).toBeVisible()
        await covered(page)
        await expect
          .poll(() => inSight(page, '.view-sheet .view-sheet__peek .legend__note'), {
            message: view,
          })
          .toBe(true)
        const colours = '.view-sheet .view-sheet__strip > *'
        if (await page.locator(colours).count())
          expect(await inSight(page, colours), view).toBe(true)
      }
    })
  }
})

test.describe('the legend of a computer', { tag: '@computer-size' }, () => {
  test('has no sheet and keeps the zone switcher', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('.legend')).toBeVisible()
    await expect(sheet(page)).toHaveCount(0)
    await expect(page.getByRole('radio', { name: 'Europe' })).toBeVisible()
  })
})
