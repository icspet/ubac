import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

const bar = (page: Page) => page.getByRole('img', { name: /^Map scale/ })

/** At each zoom, what the bar says it measures and what the ground under it does. */
const measured = (page: Page, zooms: number[]) =>
  page.evaluate((zooms) => {
    const map = window.__ubacMap
    const element = document.querySelector<HTMLElement>('.map-scale__bar')
    if (!map || !element) throw new Error('no scale')
    const { clientWidth, clientHeight } = map.getContainer()
    const [x, y] = [clientWidth / 2, clientHeight / 2]
    // In one go: the bar has to be right in the very frame of each zoom.
    return zooms.map((zoom) => {
      map.jumpTo({ zoom })
      const width = Number.parseFloat(element.style.width)
      const metres = map.unproject([x - width / 2, y]).distanceTo(map.unproject([x + width / 2, y]))
      return { metres, width }
    })
  }, zooms)

/** What it says in figures. */
const said = (page: Page) =>
  page.evaluate(() => {
    const text = (part: string) => document.querySelector(`.map-scale__${part}`)?.textContent
    return Number(text('full')) * (text('unit') === 'km' ? 1000 : 1)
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
  const zooms = Array.from({ length: 30 }, (_, i) => 9 + i * 0.2)
  let grew = 0
  const bars = await measured(page, zooms)
  for (const [i, { metres, width }] of bars.entries()) {
    expect(width).toBeGreaterThanOrEqual(59)
    expect(width).toBeLessThanOrEqual(120)
    // A round distance: 1, 2, 3 or 5 and zeros.
    const lead = metres / 10 ** Math.floor(Math.log10(metres * 1.01))
    expect(Math.min(...[1, 2, 3, 5].map((n) => Math.abs(lead / n - 1)))).toBeLessThan(0.01)
    if (width > (bars[i - 1]?.width ?? 0)) grew++
  }
  // It grows, and starts again shorter only when the distance changes.
  expect(grew).toBeGreaterThan(18)
  for (const zoom of [9, 12.3, 15]) {
    const [at] = await measured(page, [zoom])
    await expect
      .poll(async () => Math.abs((at?.metres ?? 0) / (await said(page)) - 1))
      .toBeLessThan(0.01)
  }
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
