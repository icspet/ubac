import { readFileSync } from 'node:fs'
import { pickView, viewPicker } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'
import { expect, keepPicture, type Locator, type Page, test } from './test'

test.use({ map: 'light' })

// High contrast on Windows repaints every ground as the page's own. The colours of a legend are
// data, so they stay, and what is picked has to be told apart in a light palette and a dark one.

const RESULTS = readFileSync(
  new URL(
    '../../../packages/map-engine/src/geocode/fixtures/photon-ordino-arcalis.json',
    import.meta.url,
  ),
  'utf8',
)

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
  await page.route('**/photon.komoot.io/api**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: RESULTS,
    }),
  )
})

async function open(page: Page) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
}

const painted = (all: Locator) =>
  all.evaluateAll((found) =>
    found.map((element) => {
      const { backgroundColor, backgroundImage } = getComputedStyle(element)
      return `${backgroundColor} ${backgroundImage}`
    }),
  )

/** Its ground is painted, and is not the one the system gives to everything. */
async function standsOut(one: Locator) {
  const [own, page] = await one.evaluate((element) =>
    [element, document.body].map((el) => getComputedStyle(el).backgroundColor),
  )
  expect(own).not.toBe(page)
  expect(own).not.toBe('rgba(0, 0, 0, 0)')
}

for (const view of ['Slope', 'Elevation', 'Avalanche'] as const) {
  test(`the key of ${view} keeps the colours of the map in forced colours`, async ({ page }) => {
    await open(page)
    await pickView(page, view)
    const swatches = page.locator('.legend__swatch, .danger__swatch')
    await expect(swatches.first()).toBeAttached()
    const before = await painted(swatches)
    await page.emulateMedia({ forcedColors: 'active' })
    expect(await painted(swatches)).toEqual(before)
    // A pale one on a white page, or a dark one on a black one, has an edge.
    for (const line of await swatches.evaluateAll((all) =>
      all.map((el) => getComputedStyle(el).outlineStyle),
    )) {
      expect(line).toBe('solid')
    }
    await keepPicture(page, `key-${view}`)
  })
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`in ${colorScheme} forced colours`, () => {
    test.beforeEach(({ page }) =>
      page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce', colorScheme }),
    )

    test('the button of the views shows the name of the one that is on', async ({ page }) => {
      await open(page)
      await pickView(page, 'Slope')
      const button = viewPicker(page)
      const names = button.locator('.view-picker__names')
      // The ground moves behind the glass: a flat one leaves only the name to be compared.
      await button.evaluate((el) => {
        el.style.background = 'Canvas'
      })
      const shown = await names.screenshot({ animations: 'disabled' })
      await names.getByText('Slope', { exact: true }).evaluate((el) => {
        el.textContent = ''
      })
      const empty = await names.screenshot({ animations: 'disabled' })
      expect(shown.equals(empty)).toBe(false)
      await keepPicture(page, `view-name-${colorScheme}`)
    })

    test('the north of the compass reads on its ground', async ({ page }) => {
      await open(page)
      const [letter, ink] = await page
        .locator('.compass__letter--north')
        .evaluate((el) => [getComputedStyle(el).fill, getComputedStyle(document.body).color])
      expect(letter).toBe(ink)
    })

    test('the key of the stations tells a new reading from an old one', async ({ page }) => {
      await open(page)
      await pickView(page, 'Stations')
      const dots = page.locator('.stations-key__dot')
      await expect(dots).toHaveCount(2)
      const [recent, old] = await dots.evaluateAll((all) =>
        all.map((el) => {
          const { backgroundColor, borderColor } = getComputedStyle(el)
          return { fill: backgroundColor, edge: borderColor }
        }),
      )
      expect(recent?.fill).toBe(recent?.edge)
      expect(old?.fill).not.toBe(old?.edge)
      expect(old?.edge).toBe(recent?.edge)
      await keepPicture(page, `stations-${colorScheme}`)
    })

    test('the filter shows its open tab and its picked aspects', async ({ page }) => {
      await open(page)
      await pickView(page, 'Filter')
      const tabs = page.locator('.filter-tabs .segmented__item')
      await standsOut(tabs.locator('input:checked + span'))
      // All of it is in the ink that goes with that ground.
      const inks = await tabs
        .locator('input:checked + span, input:checked + span *')
        .evaluateAll((all) => all.map((el) => getComputedStyle(el).color))
      expect(new Set(inks).size).toBe(1)
      await keepPicture(page, `filter-tabs-${colorScheme}`)
      // On a computer the three conditions are open at once.
      const aspect = tabs.filter({ hasText: 'Aspect' }).locator('input')
      if (await aspect.isVisible()) await aspect.click()
      const north = page.getByRole('button', { name: 'N', exact: true })
      const ink = () =>
        north.evaluate((sector) => {
          const fill = (part: string) =>
            getComputedStyle(sector.querySelector(part) as Element).fill
          return { letter: fill('text'), sector: fill('path') }
        })
      // Else the system paints the page's ground behind each letter, over its sector.
      await expect(north.locator('text')).toHaveCSS('forced-color-adjust', 'none')
      const before = await ink()
      const was = await north.getAttribute('aria-pressed')
      await north.click()
      await expect(north).not.toHaveAttribute('aria-pressed', String(was))
      const after = await ink()
      // The letter turns with its sector, so that it reads on both.
      expect(after.sector).not.toBe(before.sector)
      expect(after.letter).not.toBe(before.letter)
      await keepPicture(page, `filter-rose-${colorScheme}`)
    })

    test('the calendar shows the day picked and today', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-12-21T08:34:00Z'))
      await open(page)
      await pickView(page, 'Sun')
      await page.getByRole('button', { name: /^Day: / }).click()
      const calendar = page.getByRole('dialog', { name: 'Choose a day' })
      await calendar.getByRole('button', { name: 'Tuesday 22 December 2026' }).click()
      await page.getByRole('button', { name: /^Day: / }).click()
      const picked = calendar.getByRole('button', { name: 'Tuesday 22 December 2026' })
      const today = calendar.getByRole('button', { name: 'Monday 21 December 2026' })
      await expect(picked).toHaveAttribute('aria-pressed', 'true')
      await standsOut(picked)
      // The calendar opens with the keys on it.
      await expect(picked).toBeFocused()
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowLeft')
      await expect(picked).toBeFocused()
      const ring = await picked.evaluate((el) => {
        const { outlineColor, outlineStyle, color } = getComputedStyle(el)
        return { outlineColor, outlineStyle, color }
      })
      expect(ring).toEqual({ outlineColor: ring.color, outlineStyle: 'solid', color: ring.color })
      await expect(today).toHaveCSS('text-decoration-line', 'underline')
      await keepPicture(page, `calendar-${colorScheme}`)
    })

    test('the search shows the row that Enter would pick', async ({ page }) => {
      await open(page)
      const button = page.getByRole('button', { name: 'Search', exact: true })
      const box = page.getByRole('combobox', { name: 'Search places' })
      await button.or(box).first().waitFor()
      if (await button.isVisible()) await button.click()
      await box.fill('ordino arcalis')
      const rows = page.getByRole('option')
      await expect(rows.first()).toHaveAttribute('aria-selected', 'true')
      await standsOut(rows.first())
      await keepPicture(page, `search-${colorScheme}`)
    })
  })
}
