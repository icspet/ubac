import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { pickView } from './map-views'
import { ON_ICE } from './mapterhorn-mock'
import { expect, inSheet, lowerSheet, type Page, SHEET, showTab, test } from './test'

test.use({ map: 'light' })

const RESULTS = readFileSync(
  new URL(
    '../../../packages/map-engine/src/geocode/fixtures/photon-ordino-arcalis.json',
    import.meta.url,
  ),
  'utf8',
)
const NAME = 'Coll de prova'

const sheet = (page: Page) => page.getByRole('region', { name: 'Places' })
const names = (page: Page) => sheet(page).locator('.places__go bdi')
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

test.beforeEach(async ({ page, isMobile }, { tags }) => {
  test.skip(!isMobile && !tags.includes('@computer-size'), 'the tab of a phone held upright')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/photon.komoot.io/api**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: RESULTS,
    }),
  )
})

async function open(page: Page) {
  await page.goto('/#12/42.63/0.65/0/40')
  await page.locator('[data-map-ready]').waitFor()
}

async function saveView(page: Page, name = NAME) {
  await showTab(page, 'places')
  await button(page, 'Save this place').click()
  await page.getByRole('textbox', { name: 'Name of this place' }).fill(name)
  await page.keyboard.press('Enter')
}

async function search(page: Page) {
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('combobox')).toBeFocused()
  await page.getByRole('combobox').fill('ordino')
  await expect(page.getByRole('option').first()).toBeVisible()
}

const camera = (page: Page) =>
  page.evaluate(() => {
    const map = window.__ubacMap
    const { lng = 0, lat = 0 } = map?.getCenter() ?? {}
    return [lng, lat, map?.getZoom() ?? 0, map?.getPitch() ?? 0].map((n) => Number(n.toFixed(3)))
  })

test('says how to save one while there is none', async ({ page }) => {
  await open(page)
  await showTab(page, 'places')
  await expect(sheet(page).getByText('Nothing saved yet.')).toBeInViewport({ ratio: 1 })
  expect(
    (await new AxeBuilder({ page }).include('.view-sheet--places').analyze()).violations,
  ).toEqual([])
})

test('keeps the place on the screen, and goes back to it after the browser was closed', async ({
  page,
}) => {
  await open(page)
  const there = await camera(page)
  await saveView(page)
  await expect(names(page)).toHaveText([NAME])
  await page.goto('/#8/46/7')
  await page.reload()
  await page.locator('[data-map-ready]').waitFor()
  await showTab(page, 'places')
  await names(page).first().click()
  await expect.poll(() => camera(page)).toEqual(there)
  // The view is there again, low, over the map.
  await expect(sheet(page)).toHaveCount(0)
  await expect(page.locator(SHEET)).toHaveAttribute('data-at', 'low')
})

test('the star of a result saves it, and takes it away', async ({ page }) => {
  await open(page)
  await search(page)
  const star = button(page, 'Save Ordino-Arcalís')
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('option').first()).toBeVisible()
  expect((await new AxeBuilder({ page }).include('.search').analyze()).violations).toEqual([])
  await button(page, 'Close search').click()
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeFocused()
  await showTab(page, 'places')
  await expect(names(page)).toHaveText(['Ordino-Arcalís'])
  await search(page)
  await star.click()
  await expect(star).toHaveAttribute('aria-pressed', 'false')
})

test('each star is level with its result on a computer', { tag: '@computer-size' }, async ({
  page,
}) => {
  await open(page)
  await search(page)
  const middles = (selector: string) =>
    page.locator(selector).evaluateAll((all) =>
      all.map((element) => {
        const { top, height } = element.getBoundingClientRect()
        return Math.round(top + height / 2)
      }),
    )
  const results = await middles('.search__list [role="option"]')
  const stars = await middles('.search__stars button')
  expect(stars).toHaveLength(results.length)
  for (const [i, star] of stars.entries()) {
    expect(Math.abs(star - (results[i] ?? 0)), `star ${i}`).toBeLessThan(3)
  }
})

test('a place gets another name, goes, and comes back where it was', async ({ page }) => {
  await open(page)
  await saveView(page, 'First')
  await saveView(page, 'Second')
  await expect(names(page)).toHaveText(['Second', 'First'])
  await button(page, 'Rename First').click()
  await page.getByRole('textbox', { name: 'New name of First' }).fill('Camp')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(names(page)).toHaveText(['Second', 'Camp'])
  // The focus never falls off the page.
  await expect(button(page, 'Rename Camp')).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Rename Camp')).toBeFocused()
  await button(page, 'Remove Camp').click()
  await expect(names(page)).toHaveText(['Second'])
  await expect(button(page, 'Undo')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(names(page)).toHaveText(['Second', 'Camp'])
  await expect(button(page, /^Camp/)).toBeFocused()
})

test('"Undo" is in sight after the last of a long list goes', async ({ page }) => {
  await page.addInitScript(() => {
    const camera = { lng: 0.65, lat: 42.63, zoom: 12, pitch: 0 }
    const saved = Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, name: `Place ${i}`, camera }))
    localStorage.setItem('ubac:places', JSON.stringify(saved))
  })
  await open(page)
  await showTab(page, 'places')
  await button(page, 'Change the height of the panel').press('ArrowUp')
  await button(page, 'Remove Place 19').click()
  await expect(button(page, 'Undo')).toBeInViewport({ ratio: 1 })
})

test('says when the browser does not keep it, and the map goes on', async ({ page }) => {
  await open(page)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError')
    }
  })
  await saveView(page)
  await expect(sheet(page).getByText('This browser does not let Ubac save places.')).toBeVisible()
  await expect(names(page)).toHaveCount(0)
})

test('the card of a point covers the button of the search', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await open(page)
  const opener = page.getByRole('button', { name: 'Search', exact: true })
  await expect(opener).toBeVisible()
  await page.locator('canvas.maplibregl-canvas').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.readout__card[data-pinned="true"]')).toBeVisible()
  await expect(opener).toBeHidden()
})

test('Escape leaves the search from any of its buttons', async ({ page }) => {
  await open(page)
  const opener = page.getByRole('button', { name: 'Search', exact: true })
  await search(page)
  await button(page, 'Save Ordino-Arcalís').focus()
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
  // From the field the first one closes the list, and the next one the search.
  await opener.click()
  await expect(page.getByRole('option').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(opener).toBeFocused()
})

test('the date of the view is read in every tab, at the low height too', async ({ page }) => {
  await page.goto('/?view=avalanche#8/46.5/10')
  await page.locator('[data-map-ready]').waitFor()
  for (const tab of ['line', 'places'] as const) {
    await showTab(page, tab)
    await lowerSheet(page)
    await expect(page.locator(SHEET).getByText('Avalanche danger:')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('.view-sheet__of-view')).toContainText(/\d{1,2} [A-Z][a-z]{2}/)
  }
})

test('says of the view only the warning of its colours', async ({ page }) => {
  await page.goto('/?view=filter#12/42.63/0.65')
  await page.locator('[data-map-ready]').waitFor()
  await showTab(page, 'places')
  const said = page.locator('.view-sheet__of-view')
  await expect(said.getByText('Slope is not avalanche danger.')).toBeVisible()
  await expect(said).not.toContainText('elevation')
  // Relief has no colours to warn of.
  await pickView(page, 'Relief')
  await showTab(page, 'places')
  await expect(said).toBeEmpty()
})

test('leaves the glacier note to the other tabs', async ({ page }) => {
  await page.goto(`/?view=slope#12/${ON_ICE[1]}/${ON_ICE[0]}`)
  await page.locator('[data-map-ready]').waitFor()
  const note = page.locator(SHEET).getByText(/^Glacier:/)
  for (const tab of ['view', 'line'] as const) {
    await showTab(page, tab)
    await expect(note).toBeVisible()
  }
  await showTab(page, 'places')
  await expect(page.locator(SHEET).getByText('Slope is not avalanche danger.')).toBeVisible()
  await expect(note).toBeHidden()
})

test('the warning of the colours on the map is read in every tab', async ({ page }) => {
  await page.goto('/?view=slope#12/42.63/0.65')
  await page.locator('[data-map-ready]').waitFor()
  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(size)
    for (const tab of ['view', 'line', 'places'] as const) {
      await showTab(page, tab)
      await expect(page.locator(SHEET).getByText('Slope is not avalanche danger.')).toBeInViewport({
        ratio: 1,
      })
    }
  }
})

test('the search covers the screen, goes down with the finger and keeps its words when turned', async ({
  page,
}) => {
  await open(page)
  await search(page)
  const box = page.locator('.search')
  const { height = 0 } = page.viewportSize() ?? {}
  expect((await box.boundingBox())?.height).toBeGreaterThan(height * 0.9)
  await page.setViewportSize({ width: 844, height: 390 })
  expect(inSheet(page)).toBe(false)
  await expect(page.getByRole('combobox')).toHaveValue('ordino')
  await page.setViewportSize({ width: 390, height: 844 })
  const grab = await box.locator('.search__grab').boundingBox()
  if (!grab) throw new Error('no handle')
  const x = grab.x + grab.width / 2
  await page.mouse.move(x, grab.y + 10)
  await page.mouse.down()
  // A finger stays with the handle from the start; a mouse has to leave it slowly.
  await page.mouse.move(x, grab.y + 20, { steps: 5 })
  await page.mouse.move(x, grab.y + 500, { steps: 10 })
  await page.mouse.up()
  await expect(page.getByRole('combobox')).toBeHidden()
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
})
