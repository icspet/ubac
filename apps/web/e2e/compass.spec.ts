import { fileURLToPath } from 'node:url'
import { atDesk, expect, type Page, test } from './test'

test.use({ map: 'heights' })

/** Rotation in degrees (-180 to 180) of an element, read from its computed transform. */
function angleOf(page: Page, selector: string): Promise<number> {
  return page.evaluate((sel) => {
    const el = document.querySelector(sel)
    if (!el) throw new Error(`no ${sel}`)
    const m = new DOMMatrix(getComputedStyle(el).transform)
    return (Math.atan2(m.b, m.a) * 180) / Math.PI
  }, selector)
}

function jumpTo(page: Page, bearing: number, pitch: number) {
  return page.evaluate(
    (view) => {
      window.__ubacMap?.jumpTo(view)
    },
    { bearing, pitch },
  )
}

/** Waits until every tile for the current view is drawn, so a later move is not queued behind them. */
function settle(page: Page) {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.once('idle', () => resolve())
        map.triggerRepaint()
      }),
  )
}

function camera(page: Page) {
  return page.evaluate(() => ({
    bearing: window.__ubacMap?.getBearing() ?? Number.NaN,
    pitch: window.__ubacMap?.getPitch() ?? Number.NaN,
  }))
}

/** Smallest difference between two angles, in degrees. */
const gap = (a: number, b: number) => Math.abs(((((a - b + 540) % 360) + 360) % 360) - 180)

test.describe('compass', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
  })

  test('is one round 48 px button, with no MapLibre compass beside it', async ({ page }) => {
    const compass = page.getByRole('button', { name: /^Reset bearing to north/ })
    await expect(compass).toHaveCount(1)
    await expect(page.locator('.maplibregl-ctrl-compass')).toHaveCount(0)
    const box = await compass.boundingBox()
    expect(box?.width).toBeCloseTo(48, 0)
    expect(box?.height).toBeCloseTo(48, 0)
    expect(await compass.evaluate((el) => getComputedStyle(el).borderRadius)).toMatch(/50%|24px/)
  })

  test('is visible at bearing 0 and sits at the top', async ({ page }) => {
    const compass = page.getByRole('button', { name: 'Reset bearing to north, bearing 0°' })
    await expect(compass).toBeVisible()
    const box = await compass.boundingBox()
    const viewport = page.viewportSize()
    if (!box || !viewport) throw new Error('no box')
    // In the middle of a phone, under the top row; on a computer in the row, by the right edge.
    if (atDesk(page)) {
      expect(box.x).toBeGreaterThan(viewport.width - 200)
      expect(box.y).toBeLessThan(32)
    } else {
      expect(box.x + box.width / 2).toBeCloseTo(viewport.width / 2, 0)
      expect(box.y).toBeGreaterThan(48)
    }
  })

  test('the needle follows the map bearing within 1 degree and the letters stay upright', async ({
    page,
  }) => {
    for (const bearing of [135, -18, 90, 179, -179, 1]) {
      await jumpTo(page, bearing, 40)
      await expect
        .poll(async () => gap(await angleOf(page, '.compass__needle'), -bearing))
        .toBeLessThanOrEqual(1)
      expect(await angleOf(page, '.compass__letters')).toBeCloseTo(0, 5)
      for (const letter of await page.locator('.compass__letter').all()) {
        expect(await letter.evaluate((el) => getComputedStyle(el).transform)).toBe('none')
      }
    }
  })

  test('the name reads the bearing', async ({ page }) => {
    await jumpTo(page, 135, 40)
    await expect(
      page.getByRole('button', { name: 'Reset bearing to north, bearing 135°' }),
    ).toBeVisible()
  })

  test('a click returns to north within 1 s and keeps the pitch', async ({ page }) => {
    await jumpTo(page, 135, 52)
    // The software renderer in CI draws a terrain frame in hundreds of milliseconds, and the
    // move can only end on a frame. Drop the terrain so this measures the reset, not the GPU.
    await page.evaluate(() => window.__ubacMap?.setTerrain(null))
    await settle(page)
    const compass = page.getByRole('button', { name: /^Reset bearing to north/ })
    // Time it inside the page, from the click to the end of the move, so test-runner latency
    // does not count against the 1 s.
    await page.evaluate(() => {
      const w = window as unknown as { resetMs?: number }
      let t0 = 0
      document.querySelector('.compass')?.addEventListener(
        'click',
        () => {
          t0 = performance.now()
        },
        { capture: true },
      )
      window.__ubacMap?.on('moveend', () => {
        w.resetMs = performance.now() - t0
      })
    })
    await compass.click()
    await page.waitForFunction(
      () => (window as unknown as { resetMs?: number }).resetMs !== undefined,
    )
    const took = await page.evaluate(() => (window as unknown as { resetMs: number }).resetMs)
    expect(took).toBeLessThanOrEqual(1000)
    expect((await camera(page)).bearing).toBe(0)
    const after = await camera(page)
    expect(after.pitch).toBeCloseTo(52, 1)
    await expect
      .poll(async () => Math.abs(await angleOf(page, '.compass__needle')))
      .toBeLessThanOrEqual(1)
  })

  for (const key of ['Enter', 'Space']) {
    test(`${key} on the focused compass returns to north`, async ({ page }) => {
      await jumpTo(page, -70, 30)
      await settle(page)
      await page.getByRole('button', { name: /^Reset bearing to north/ }).focus()
      await page.keyboard.press(key)
      await page.waitForFunction(() => Math.abs(window.__ubacMap?.getBearing() ?? 1) < 0.5, null, {
        timeout: 10_000,
      })
      expect((await camera(page)).pitch).toBeCloseTo(30, 1)
    })
  }

  test('under reduced motion the bearing resets with no animation', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.reload()
    await page.locator('[data-map-ready]').waitFor()
    await jumpTo(page, 135, 40)
    await page.getByRole('button', { name: /^Reset bearing to north/ }).click()
    // No frames in between: the bearing is already 0 when the click has returned.
    expect((await camera(page)).bearing).toBe(0)
  })

  test('has a visible focus ring', async ({ page }) => {
    const compass = page.getByRole('button', { name: /^Reset bearing to north/ })
    for (
      let i = 0;
      i < 15 && !(await compass.evaluate((el) => el === document.activeElement));
      i++
    ) {
      await page.keyboard.press('Tab')
    }
    await expect(compass).toBeFocused()
    expect(await compass.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    expect(
      await compass.evaluate((el) => Number.parseFloat(getComputedStyle(el).outlineWidth)),
    ).toBeGreaterThanOrEqual(2)
  })

  test('matches the visual baseline', async ({ page }) => {
    await jumpTo(page, 135, 40)
    // MapLibre lists a source's credit once it has loaded tiles: wait for the elevation credit, so a
    // slow DEM source cannot leave it out of the picture.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText('© Mapterhorn', {
      timeout: 30_000,
    })
    await expect(page).toHaveScreenshot('compass.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})
