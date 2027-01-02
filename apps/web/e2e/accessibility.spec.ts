/** What axe and a zoomed page find in every view (#458). */
import AxeBuilder from '@axe-core/playwright'
import { pickView, VIEWS } from './map-views'
import { expect, inSheet, LEGEND, type Page, raise, SHEET, sizeTag, test } from './test'

test.use({ map: 'light' })

async function open(page: Page) {
  await page.goto('/#13.5/42.63/0.65')
  await page.locator('[data-map-ready]').waitFor()
}

test('axe finds nothing in any view, with its details open', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  for (const view of VIEWS) {
    await pickView(page, view)
    // Relief has nothing more to say on a computer.
    if (inSheet(page) && view !== 'Relief') await raise(page)
    // The letters of the compass are a drawing, and its name says what the button does.
    const { violations } = await new AxeBuilder({ page }).exclude('.compass').analyze()
    expect(
      violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(', ')}`),
      view,
    ).toEqual([])
  }
})

test('the legend of Slope is whole with the page zoomed to 400 %', { tag: sizeTag(false) }, async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 256 })
  await open(page)
  await pickView(page, 'Slope')
  const rows = page.locator(`${LEGEND} .legend__row`)
  await expect(rows).toHaveCount(5)
  for (const row of await rows.all()) {
    await row.scrollIntoViewIfNeeded()
    await expect(row).toBeInViewport({ ratio: 1 })
    const reached = await row.evaluate((element) => {
      const { right, top, height } = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(right - 2, top + height / 2))
    })
    expect(reached, (await row.textContent()) ?? '').toBe(true)
  }
  // Nothing runs out of its side, where it would be cut.
  expect(
    await page.locator(LEGEND).evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0)
  await page.getByText('Slope is not avalanche danger.').scrollIntoViewIfNeeded()
  await expect(page.getByText('Slope is not avalanche danger.')).toBeInViewport({ ratio: 1 })
})

test('the keyboard on the credit of the map is not under a raised panel', {
  tag: sizeTag(true),
}, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await pickView(page, 'Slope')
  await raise(page)
  await page.locator('.maplibregl-canvas').focus()
  await page.keyboard.press('Tab')
  const credit = page.locator('.maplibregl-ctrl-attrib-button')
  await expect(credit).toBeFocused()
  await expect(page.locator(SHEET)).toHaveAttribute('data-at', 'low')
  await credit.click({ trial: true })
})
