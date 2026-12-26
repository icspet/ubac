import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

const bar = (page: Page) => page.getByRole('img', { name: /^Map scale/ })

/** What the bar says it measures, and what the ground under it does. */
const measured = (page: Page) =>
  page.evaluate(() => {
    const map = window.__ubacMap
    const element = document.querySelector<HTMLElement>('.map-scale__bar')
    if (!map || !element) throw new Error('no scale')
    const { clientWidth, clientHeight } = map.getContainer()
    const width = Number.parseFloat(element.style.width)
    const [x, y] = [clientWidth / 2, clientHeight / 2]
    const metres = map.unproject([x - width / 2, y]).distanceTo(map.unproject([x + width / 2, y]))
    const full = Number(element.querySelector('.map-scale__full')?.textContent)
    const unit = element.querySelector('.map-scale__unit')?.textContent === 'km' ? 1000 : 1
    return { said: full * unit, metres, width }
  })

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
  await page.goto('/#12/42.63/0.65')
  await page.locator('[data-map-ready]').waitFor()
  // The open credit takes its place for the first seconds.
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden()
})

test('the bar measures what it says, and follows every bit of zoom', async ({ page }) => {
  await expect(bar(page)).toBeInViewport({ ratio: 1 })
  let last = 0
  let grew = 0
  for (let zoom = 9; zoom < 15; zoom += 0.23) {
    await page.evaluate((z) => window.__ubacMap?.jumpTo({ zoom: z }), zoom)
    const { said, metres, width } = await measured(page)
    expect(Math.abs(metres / said - 1)).toBeLessThan(0.01)
    expect(width).toBeGreaterThanOrEqual(59)
    expect(width).toBeLessThanOrEqual(120)
    if (width > last) grew++
    last = width
  }
  // It grows, and starts again shorter only when the distance changes.
  expect(grew).toBeGreaterThan(15)
})

test('lies at the bottom right with the "i", clear of the controls', async ({ page, isMobile }) => {
  if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
  const box = async (selector: string) => {
    const found = await page.locator(selector).boundingBox()
    if (!found) throw new Error(`${selector} is not on screen`)
    return found
  }
  const scale = await box('.map-scale')
  const info = await box('.maplibregl-ctrl-attrib-button')
  const { width, height } = page.viewportSize() as { width: number; height: number }
  expect(scale.x + scale.width).toBeLessThanOrEqual(info.x)
  expect(width - info.x - info.width).toBeLessThan(24)
  expect(info.y).toBeGreaterThan(height / 2)
  for (const selector of ['.legend', '.chrome--bottom .segmented']) {
    const other = await box(selector)
    const apart =
      scale.x >= other.x + other.width ||
      other.y >= Math.max(scale.y + scale.height, info.y + info.height)
    expect(apart, selector).toBe(true)
  }
})
