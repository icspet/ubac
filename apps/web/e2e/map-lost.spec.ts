import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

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

/** The colour of the ground at a few places of the map, once it is all drawn. */
const ground = (page: Page) =>
  page.evaluate(async () => {
    const map = window.__ubacMap
    if (!map) throw new Error('no map')
    const canvas = map.getCanvas()
    const drawn = new Promise((resolve) => map.once('render', resolve))
    map.triggerRepaint()
    await drawn
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext('2d')
    copy?.drawImage(canvas, 0, 0)
    return [0.45, 0.55, 0.65].map((x) => {
      const at = [Math.round(canvas.width * x), Math.round(canvas.height * 0.6)] as const
      return Array.from(copy?.getImageData(...at, 1, 1).data ?? [])
    })
  })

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

test('while they are gone no control answers, and the page can be reloaded', {
  tag: '@light-map',
}, async ({ page }) => {
  await open(page)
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
  await page.screenshot({ path: test.info().outputPath('lost.png') })
  await dialog(page).getByRole('button', { name: 'Reload the page' }).click()
  await page.locator('[data-map-ready]').waitFor()
  await expect(dialog(page)).toBeHidden()
})
