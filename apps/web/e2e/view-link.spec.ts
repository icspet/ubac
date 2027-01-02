import { pickView, viewPicker } from './map-views'
import { ANETO_VIEW, mockDem, mockMapterhorn } from './mapterhorn-mock'
import {
  closeFilter,
  expect,
  filterPanel,
  keepPicture,
  openFilter,
  type Page,
  pressDraw,
  test,
} from './test'

test.use({ map: 'light' })

// Card #218: the filter kept on the device, and the address that says the view (spec 003, FR-006).

// Rounded as MapLibre writes it, so that the map rewriting its hash changes nothing.
const HASH = `#14/${ANETO_VIEW[1].toFixed(5)}/${ANETO_VIEW[0].toFixed(5)}`
const LINK = `/?view=filter&slope=35-&aspect=N,NE&elevation=2200-${HASH}`
const SAID = 'N, NE, 35° and over'

const panel = filterPanel
const folded = (page: Page) => page.getByRole('region', { name: 'Terrain filter' })
const query = (page: Page) => new URL(page.url()).search
const ready = (page: Page) => page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })

async function open(page: Page, url = `/${HASH}`) {
  await page.goto(url)
  await ready(page)
}

const unfold = openFilter

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
})

test('keeps the filter across a reload, with or without the query', async ({ page }) => {
  await open(page)
  await pickView(page, 'Filter')
  await panel(page).getByRole('button', { name: 'N', exact: true }).click()
  await expect.poll(() => query(page)).toBe('?view=filter&slope=30-45&aspect=N')
  await page.reload()
  await ready(page)
  await expect(folded(page)).toContainText('N, 30–45°')
  // The address as it was before this card: what is stored.
  await open(page)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Filter')
  await expect(folded(page)).toContainText('N, 30–45°')
})

test('a link opens its view and filter over what is stored', async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('ubac:view', 'slope')
    window.localStorage.setItem('ubac:filter', 'slope=25-30&aspect=S')
  })
  await open(page, LINK)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Filter')
  await expect(folded(page)).toContainText(SAID)
  await expect(folded(page)).toContainText('from 2200 m')
  expect(page.url()).toContain(LINK)
})

test('a bad link opens with the default for each bad part and no error', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await open(page, `/?view=filter&slope=99-&aspect=N,X&elevation=2200-${HASH}`)
  await expect(folded(page)).toContainText('All aspects, 30–45°')
  await expect(folded(page)).toContainText('from 2200 m')
  await expect.poll(() => query(page)).toBe('?view=filter&slope=30-45&elevation=2200-')
  await open(page, `/?view=nothing${HASH}`)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
  expect(errors).toEqual([])
})

test('the address follows the view, keeping the hash, other parameters and history', async ({
  page,
}) => {
  await open(page, `/?ref=abc${HASH}`)
  await expect.poll(() => query(page)).toBe('?view=relief&ref=abc')
  const entries = await page.evaluate(() => history.length)
  await pickView(page, 'Slope')
  await expect.poll(() => query(page)).toBe('?view=slope&ref=abc')
  await pickView(page, 'Filter')
  await expect.poll(() => query(page)).toBe('?view=filter&slope=30-45&ref=abc')
  await pickView(page, 'Elevation')
  await expect.poll(() => query(page)).toBe('?view=elevation&ref=abc')
  expect(new URL(page.url()).hash).toBe(HASH)
  expect(await page.evaluate(() => history.length)).toBe(entries)
  // MapLibre still writes the hash, and leaves the query.
  await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 13 }))
  await expect.poll(() => new URL(page.url()).hash).toContain('#13/')
  expect(query(page)).toBe('?view=elevation&ref=abc')
})

test('the address says what is painted after going back', async ({ page }) => {
  await open(page, `/?view=filter&slope=30-45${HASH}`)
  // The hash alone changes, as when the address bar is edited: a new history entry.
  await page.evaluate(() => {
    window.location.hash = window.location.hash.replace('#14/', '#13/')
  })
  await unfold(page)
  const tab = panel(page).locator('.filter-tabs label', { hasText: /^Slope/ })
  if (await tab.isVisible()) await tab.click()
  await panel(page).getByRole('button', { name: 'Raise slope from' }).click()
  await expect.poll(() => query(page)).toBe('?view=filter&slope=35-45')
  await page.goBack()
  await expect.poll(() => new URL(page.url()).hash).toContain('#14/')
  await expect.poll(() => query(page)).toBe('?view=filter&slope=35-45')
  await expect(panel(page).getByRole('status', { name: 'slope from' })).toContainText('35°')
})

test('the address keeps the picked view while the filter is put aside', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 })
  await open(page)
  await pickView(page, 'Filter')
  await closeFilter(page)
  await pressDraw(page)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
  await expect.poll(() => query(page)).toBe('?view=filter&slope=30-45')
})

test('copies the link and says so without moving anything', { tag: '@chromium' }, async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, LINK)
  await unfold(page)
  const button = panel(page).getByRole('button', { name: 'Copy link' })
  const link = panel(page).getByRole('link', { name: 'Avalanche bulletins' })
  const boxes = async () => [
    await panel(page).boundingBox(),
    await link.boundingBox(),
    await panel(page).locator('.copy-link').boundingBox(),
  ]
  // What the map has to say of its data comes first, and can take a line.
  await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded())
  let before = await boxes()
  await expect(async () => {
    const last = before
    before = await boxes()
    expect(before).toEqual(last)
  }).toPass({ intervals: [250] })
  await button.click()
  await expect(panel(page).getByRole('button', { name: 'Link copied' })).toBeVisible()
  await expect(panel(page).getByRole('status').filter({ hasText: 'Link copied' })).toHaveCount(1)
  expect(await boxes()).toEqual(before)
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())
  await expect(button).toBeVisible()
})

test('copies what is set, not what the address still says', { tag: '@chromium' }, async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, LINK)
  await unfold(page)
  // The address is written at once but for a burst, which is made here: then it says less than what
  // is set. React renders between presses.
  const bar = await panel(page).evaluate(async (root) => {
    const press = (selector: string) =>
      root.querySelector(selector)?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    for (let i = 0; i < 13; i++) {
      press('.filter-rose [aria-label="E"]')
      await Promise.resolve()
    }
    press('.filter-rose [aria-label="S"]')
    await Promise.resolve()
    press('.copy-link')
    return window.location.search
  })
  expect(bar).toContain('aspect=N,NE')
  expect(bar).not.toContain(',S&')
  await expect(panel(page).getByRole('button', { name: 'Link copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('aspect=N,NE,E,S&')
  // And the address gets there.
  await expect.poll(() => query(page)).toContain('aspect=N,NE,E,S&')
  // What was copied is no longer what is set.
  await panel(page).getByRole('button', { name: 'W', exact: true }).click()
  await expect(panel(page).getByRole('button', { name: 'Copy link' })).toBeVisible()
  await expect(panel(page).getByRole('button', { name: 'Link copied' })).toHaveCount(0)
})

test('shows the link to copy by hand when the clipboard refuses', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException('denied'))
  })
  await open(page, LINK)
  await unfold(page)
  const asked = new Promise<string>((resolve) => {
    page.once('dialog', (dialog) => {
      resolve(dialog.defaultValue())
      void dialog.dismiss()
    })
  })
  await panel(page).getByRole('button', { name: 'Copy link' }).click()
  expect(await asked).toBe(page.url())
  await expect(panel(page).getByRole('button', { name: 'Link copied' })).toHaveCount(0)
})

for (const size of [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 844, height: 390 },
]) {
  test(`fits the copy button at ${size.width}x${size.height}`, { tag: '@chromium' }, async ({
    page,
    context,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone sizes')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await page.setViewportSize(size)
    await open(page, LINK)
    await unfold(page)
    const button = panel(page).locator('.copy-link')
    const link = panel(page).getByRole('link')
    await expect(button).toBeInViewport({ ratio: 1 })
    await expect(link).toBeInViewport({ ratio: 1 })
    const [a, b] = [await button.boundingBox(), await link.boundingBox()]
    if (!a || !b) throw new Error('not on screen')
    expect(a.height).toBeGreaterThanOrEqual(48)
    expect(a.width).toBeGreaterThanOrEqual(48)
    // One row, beside the bulletins.
    expect(a.x).toBeGreaterThanOrEqual(b.x + b.width)
    expect(a.y).toBe(b.y)
    // Within the panel, with its icon, and the same once it says it has copied.
    const outer = await panel(page).boundingBox()
    if (!outer) throw new Error('no panel')
    expect(a.x + a.width).toBeLessThanOrEqual(outer.x + outer.width)
    await expect(button.locator('svg[data-icon="link"]')).toBeVisible()
    const parts = async () => [
      await panel(page).boundingBox(),
      await link.boundingBox(),
      await button.boundingBox(),
      await button.locator('svg').boundingBox(),
    ]
    const before = await parts()
    await button.click()
    await expect(panel(page).getByRole('button', { name: 'Link copied' })).toBeVisible()
    expect(await parts()).toEqual(before)
    await keepPicture(page, `copied-${size.width}x${size.height}`)
    await expect(panel(page).getByRole('button', { name: 'Copy link' })).toBeVisible()
    await keepPicture(page, `copy-${size.width}x${size.height}`)
  })
}
