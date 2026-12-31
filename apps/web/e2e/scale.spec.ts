import { mockBulletin, tapRegion } from './bulletin-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, frameDrawn, type Page, sizeTag, test } from './test'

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

test('the bar measures what it says, and follows every bit of zoom', async ({
  page,
  browserName,
}) => {
  // WebKit rounds the part it sees of a width with decimals.
  await expect(bar(page)).toBeInViewport({ ratio: browserName === 'webkit' ? 0.99 : 1 })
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

test('its figures keep their shape while the bar goes to a new distance', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await measured(page, [12])
  const before = await said(page)
  const seen = await page.evaluate(async () => {
    const element = document.querySelector<HTMLElement>('.map-scale__bar')
    const figures = [...document.querySelectorAll<HTMLElement>('.map-scale__bar > span')]
    window.__ubacMap?.jumpTo({ zoom: 13 })
    // Halfway, whatever the speed of the machine.
    const [animation] = element?.getAnimations() ?? []
    if (!animation) throw new Error('the bar jumps')
    animation.pause()
    animation.currentTime = 60
    await new Promise(requestAnimationFrame)
    const stretched = figures.map((f) => f.getBoundingClientRect().width / f.offsetWidth)
    return { stretched, animated: figures.flatMap((f) => f.getAnimations()).length }
  })
  for (const ratio of seen.stretched) expect(Math.abs(ratio - 1)).toBeLessThan(0.1)
  expect(seen.animated).toBe(0)
  await expect.poll(() => said(page)).toBeLessThan(before)
})

// Whatever is at the bottom of an upright phone, a safety note above all, stays clear of them.
for (const [width, height] of [
  [1280, 800],
  [390, 844],
  [375, 667],
  [320, 568],
] as const) {
  test(`stands at the bottom right with the "i", over nothing, at ${width}x${height}`, {
    tag: sizeTag(width < 900),
  }, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await mockBulletin(page)
    const box = async (selector: string) => {
      const found = await page.locator(selector).boundingBox()
      if (!found) throw new Error(`${selector} is not on screen`)
      return found
    }
    const clear = async (others: string[]) => {
      const info = await box('.maplibregl-ctrl-attrib-button')
      const scale = await box('.map-scale')
      // On most phones the "i" is in the corner of the screen, under the scale.
      const cornered = width > 350 && width <= 720
      if (cornered) expect(scale.y + scale.height).toBeLessThanOrEqual(info.y)
      else expect(scale.x + scale.width).toBeLessThanOrEqual(info.x)
      expect(width - info.x - info.width).toBeLessThan(24)
      expect(info.y).toBeGreaterThan(height / 4)
      for (const selector of others) {
        const b = await box(selector)
        for (const a of [info, scale]) {
          const over =
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height
          expect(over, `${selector} ${JSON.stringify([a, b])}`).toBe(false)
        }
      }
    }
    const always = ['.compass', '.map-tools', '.chrome--bottom .segmented']
    for (const view of ['Slope', 'Elevation', 'Sun', 'Avalanche'] as const) {
      await pickView(page, view)
      await expect(page.locator('.legend')).toBeVisible()
      await expect(async () => clear([...always, '.legend'])).toPass()
    }
    // The card of a region is in the place of the legend.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.8, 42.65], zoom: 8 }))
    await tapRegion(page, 'ES-CT-RF')
    await expect(async () => clear([...always, '.region-card'])).toPass()
    // The open credit grows up from its "i", which does not move.
    // Measured again while the card of the region, which it stands on, is still filling in.
    const button = page.locator('.maplibregl-ctrl-attrib-button')
    const credit = page.locator('.maplibregl-ctrl-attrib-inner')
    await expect(async () => {
      if (await credit.isVisible()) await button.click()
      await expect(credit).toBeHidden()
      await frameDrawn(page)
      const before = await box('.maplibregl-ctrl-attrib-button')
      await button.click()
      await expect(credit).toBeVisible()
      await frameDrawn(page)
      const after = await box('.maplibregl-ctrl-attrib-button')
      expect(Math.abs(after.y - before.y)).toBeLessThan(1)
      expect(Math.abs(after.x - before.x)).toBeLessThan(1)
    }).toPass()
  })
}
