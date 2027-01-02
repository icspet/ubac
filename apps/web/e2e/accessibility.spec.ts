/** What axe, the keyboard and a zoomed page find in every view (#458). */
import AxeBuilder from '@axe-core/playwright'
import type { Locator } from '@playwright/test'
import { pickView, VIEWS } from './map-views'
import {
  atDesk,
  expect,
  inSheet,
  LEGEND,
  lowerSheet,
  type Page,
  raise,
  SHEET,
  settled,
  sizeTag,
  test,
} from './test'

test.use({ map: 'light' })

/** What axe checks: the rules of WCAG 2.2 A and AA, some off by default, and its good practices. */
const RULES = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']

async function open(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/#13.5/42.63/0.65')
  await page.locator('[data-map-ready]').waitFor()
}

async function found(page: Page, covered: string[] = []) {
  // The letters of the compass are a drawing, and its name says what the button does.
  const axe = new AxeBuilder({ page }).withTags(RULES).exclude('.compass')
  for (const selector of covered) axe.exclude(selector)
  const { violations } = await axe.analyze()
  return violations.map(({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target).join(', ')}`)
}

/** Puts a part of a scroller in its middle, away from the line at its foot that says it goes on. */
const centre = (locator: Locator) =>
  locator.evaluate((element) => element.scrollIntoView({ block: 'center' }))

/** Whether the middle of a box, and both of its ends, have nothing over them. */
const uncovered = (locator: Locator) =>
  locator.evaluate((element) => {
    // A note that runs on after another has a box for each of its lines.
    const lines = element.getClientRects()
    const { left, right, top, height } = lines[lines.length >> 1] as DOMRect
    return [left + 2, (left + right) / 2, right - 2].every((x) =>
      element.contains(document.elementFromPoint(x, top + height / 2)),
    )
  })

test('axe finds nothing in any view, with its details open', async ({ page }) => {
  await open(page)
  for (const view of VIEWS) {
    await pickView(page, view)
    if (inSheet(page) && !atDesk(page)) await lowerSheet(page)
    expect(await found(page), view).toEqual([])
    // Relief has nothing more to say on a computer.
    if (!inSheet(page) || view === 'Relief') continue
    await raise(page)
    // On a phone the raised panel is over the credit, which axe takes for a target cut in half.
    expect(await found(page, atDesk(page) ? [] : ['.maplibregl-ctrl-attrib']), view).toEqual([])
  }
})

test('every legend, and what it opens, is whole with the page zoomed to 400 %', {
  tag: sizeTag(false),
}, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 256 })
  await open(page)
  for (const view of VIEWS.filter((name) => name !== 'Filter')) {
    await pickView(page, view)
    const legend = page.locator(LEGEND)
    await expect(legend).toBeVisible()
    for (const part of await legend.locator('.legend__row, .legend__note').all()) {
      // The details are behind the "i".
      if (!(await part.isVisible())) continue
      await centre(part)
      expect(await uncovered(part), `${view}: ${await part.textContent()}`).toBe(true)
    }
    // Nothing runs out of its side, where it would be cut.
    expect(
      await legend.evaluate((element) => element.scrollWidth - element.clientWidth),
      view,
    ).toBeLessThanOrEqual(0)
    for (const button of await legend.locator('.info__button, .day-picker__button').all()) {
      // By keyboard: a mouse left there opens the "i" again when it scrolls back under it.
      await button.press('Enter')
      const panel = legend.locator('.info__panel:visible, .day-picker__panel:visible')
      await expect(panel).toBeInViewport({ ratio: 1 })
      for (const words of await panel.locator('p, td button').all()) {
        await centre(words)
        expect(await uncovered(words), `${view}: ${await words.textContent()}`).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(panel).toHaveCount(0)
    }
  }
})

test('nothing the keyboard goes to is under a raised panel', { tag: sizeTag(true) }, async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await pickView(page, 'Filter')
  const grab = page.getByRole('button', { name: 'Change the height of the panel' })
  for (const [name, from, key] of [
    ['Show my location', grab, 'Shift+Tab'],
    ['Toggle attribution', page.locator('.maplibregl-canvas'), 'Tab'],
  ] as const) {
    await grab.press('ArrowUp')
    await grab.press('ArrowUp')
    await settled(page.locator(SHEET))
    await expect(page.locator(SHEET)).toHaveAttribute('data-at', 'full')
    await from.focus()
    await page.keyboard.press(key)
    const control = page.getByLabel(name, { exact: true })
    await expect(control).toBeFocused()
    await expect(page.locator(SHEET)).toHaveAttribute('data-at', 'low')
    await control.click({ trial: true })
  }
})
