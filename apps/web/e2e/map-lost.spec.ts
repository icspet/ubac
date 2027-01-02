import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { mockSlopedDem } from './sloped-dem'
import { IN_SHADE, mockSunDem, SUN_VIEW } from './sun-dem'
import { expect, keepPicture, type Page, showLineButtons, test } from './test'

// What it checks is how the 3D relief is painted again.
test.use({ map: 'real' })

/** What gives the context back, kept in the page. */
declare global {
  interface Window {
    __lost?: WEBGL_lose_context | null
  }
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'The map stopped drawing' })

async function open(page: Page) {
  await mockMapterhorn(page)
  await mockDem(page)
  await mockSlopedDem(page)
  await page.goto('/#13/42.63/0.65/0/50')
  await page.locator('[data-map-ready]').waitFor()
}

const lose = (page: Page) =>
  page.evaluate(() => {
    const gl = window.__ubacMap?.getCanvas().getContext('webgl2')
    window.__lost = gl?.getExtension('WEBGL_lose_context') ?? null
    window.__lost?.loseContext()
  })

const PLACES = [0.45, 0.55, 0.65].map((x) => [x, 0.6] as const)

/** The colour of the map at each place, given as parts of its width and height. */
const ground = (page: Page, places: readonly (readonly [number, number])[] = PLACES) =>
  page.evaluate(async (places) => {
    const map = window.__ubacMap
    if (!map) throw new Error('no map')
    const canvas = map.getCanvas()
    const drawn = new Promise((resolve) => map.once('render', resolve))
    map.triggerRepaint()
    await drawn
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')
    copy?.drawImage(canvas, 0, 0)
    return places.map(([x, y]) => {
      const at = [Math.round(canvas.width * x), Math.round(canvas.height * y)] as const
      return Array.from(copy?.getImageData(...at, 1, 1).data ?? [])
    })
  }, places)

const settled = (page: Page) =>
  page.waitForFunction(() => window.__ubacMap?.loaded() && window.__ubacMap.areTilesLoaded())

test('the ground has its own colours again when the graphics come back', async ({ page }) => {
  await open(page)
  await pickView(page, 'Elevation')
  await expect(page.locator('.legend__loading')).toHaveText('')
  await settled(page)
  const before = await ground(page)
  const camera = page.url()
  await lose(page)
  await expect(dialog(page)).toBeVisible()
  await page.evaluate(() => window.__lost?.restoreContext())
  await expect(dialog(page)).toBeHidden()
  await settled(page)
  await expect
    .poll(async () => {
      const after = await ground(page)
      return Math.max(
        ...after.flatMap((c, i) => c.map((v, k) => Math.abs(v - (before[i]?.[k] ?? 0)))),
      )
    })
    .toBeLessThan(12)
  expect(page.url()).toBe(camera)
  // The controls answer again.
  await pickView(page, 'Slope')
})

test('the shade of the sun view comes back with the graphics', async ({ page }) => {
  await mockMapterhorn(page)
  await mockSunDem(page)
  // Midday in the Pyrenees, with the sun in the south.
  await page.clock.setFixedTime(new Date('2026-12-21T11:50:00Z'))
  await page.goto(`/${SUN_VIEW}`)
  await page.locator('[data-map-ready]').waitFor()
  await pickView(page, 'Sun')
  await expect(page.locator('.legend__loading')).toHaveText('')
  const blueness = async () => {
    const at = await page.evaluate((place) => {
      const point = window.__ubacMap?.project(place)
      const { width = 1, height = 1 } = window.__ubacMap?.getCanvas().getBoundingClientRect() ?? {}
      return [(point?.x ?? 0) / width, (point?.y ?? 0) / height] as const
    }, IN_SHADE)
    const [[red = 0, , blue = 0] = []] = await ground(page, [at])
    return blue - red
  }
  await expect.poll(blueness).toBeGreaterThan(40)
  await lose(page)
  await expect(dialog(page)).toBeVisible()
  await page.evaluate(() => window.__lost?.restoreContext())
  await expect(dialog(page)).toBeHidden()
  await settled(page)
  await expect.poll(blueness).toBeGreaterThan(40)
})

test('while they are gone no control answers, and the page can be reloaded', {
  tag: '@light-map',
}, async ({ page }) => {
  await open(page)
  await showLineButtons(page)
  await lose(page)
  await expect(dialog(page)).toBeVisible()
  // Not even with a second Escape, which a dialog cannot refuse.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeVisible()
  const reached = await page
    .getByRole('button', { name: 'Draw', exact: true })
    .evaluate((button) => {
      const { left, top, width, height } = button.getBoundingClientRect()
      return button.contains(document.elementFromPoint(left + width / 2, top + height / 2))
    })
  expect(reached).toBe(false)
  await expect.poll(() => dialog(page).evaluate((d) => getComputedStyle(d).opacity)).toBe('1')
  await keepPicture(page, 'lost')
  await dialog(page).getByRole('button', { name: 'Reload the page' }).click()
  await page.locator('[data-map-ready]').waitFor()
  await expect(dialog(page)).toBeHidden()
})

test('a browser with no WebGL 2 says so, over an app that is there', { tag: '@light-map' }, async ({
  page,
}) => {
  await page.addInitScript(() => {
    const { getContext } = HTMLCanvasElement.prototype
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string) {
      return kind === 'webgl2' ? null : getContext.call(this, kind)
    } as typeof getContext
  })
  await page.goto('/')
  const told = page.getByRole('dialog', { name: 'This browser cannot draw the map' })
  await expect(told).toBeVisible()
  await expect(told).toContainText('The map needs WebGL 2.')
  await expect(told.getByRole('button')).toBeFocused()
  await expect(page.locator('.view-picker__button')).toBeVisible()
  await keepPicture(page, 'no-webgl')
  // Nothing behind it can be used, and Escape does not close it.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(told).toBeVisible()
  await Promise.all([
    page.waitForEvent('load'),
    told.getByRole('button', { name: 'Reload the page' }).click(),
  ])
  await expect(told).toBeVisible()
})

test('an error in the app leaves a message and not an empty page', { tag: '@light-map' }, async ({
  page,
}) => {
  await open(page)
  // What a page translator does: takes away something that React goes on to remove.
  await page.evaluate(() => document.querySelector('.legend, .view-sheet')?.remove())
  // The press goes through, and then the picker it waits for is gone with the app.
  await pickView(page, 'Filter').catch(() => {})
  const told = page.getByRole('dialog', { name: 'The app stopped' })
  await expect(told).toBeVisible()
  await expect(told.getByRole('button')).toBeFocused()
  await keepPicture(page, 'app-stopped')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(told).toBeVisible()
  await told.getByRole('button', { name: 'Reload the page' }).click()
  await page.locator('[data-map-ready]').waitFor()
  await expect(told).toBeHidden()
})
