import { pickView, viewList, viewPicker } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'
import { expect, type Locator, type Page, test } from './test'

test.use({ map: 'light' })

// Cards #265 and #258: one set of icons, filled when its thing is selected or active, a top row
// that fits every screen, and an "i" with no solid ground.

const draw = (page: Page) => page.getByRole('button', { name: 'Draw', exact: true })
const gpx = (page: Page) => page.getByRole('button', { name: 'Open GPX' })
const icon = (button: Locator) => button.locator('svg[data-icon]').first()

const GPX = {
  name: 'line.gpx',
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from(
    '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.63" lon="0.65"></trkpt><trkpt lat="42.64" lon="0.66"></trkpt></trkseg></trk></gpx>',
  ),
}

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

async function open(page: Page) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
}

/** The box of a button, to the pixel. */
const box = async (button: Locator) => {
  const found = await button.boundingBox()
  if (!found) throw new Error('not on the page')
  return [found.x, found.y, found.width, found.height].map(Math.round)
}

test('the active view has the filled icon, on the button and in the list', async ({ page }) => {
  await open(page)
  await pickView(page, 'Slope')
  await expect(icon(viewPicker(page))).toHaveAttribute('data-icon', 'slope')
  await expect(icon(viewPicker(page))).toHaveAttribute('data-filled', 'true')
  await viewPicker(page).click()
  await expect(viewPicker(page)).toHaveAttribute('aria-expanded', 'true')
  const options = viewList(page).getByRole('button')
  await expect(options.locator('svg[data-icon]')).toHaveCount(5)
  await expect(options.locator('svg[data-filled="true"]')).toHaveCount(1)
  const chosen = viewList(page).getByRole('button', { name: 'Slope', exact: true })
  await expect(chosen).toHaveAttribute('aria-pressed', 'true')
  await expect(icon(chosen)).toHaveAttribute('data-filled', 'true')
})

test('a filled icon has the silhouette of its line one', async ({ page }) => {
  await open(page)
  const size = (option: Locator) =>
    icon(option).evaluate((svg) => {
      const { x, y, width, height } = (svg as SVGSVGElement).getBBox()
      return [x, y, width, height]
    })
  for (const name of ['Relief', 'Slope', 'Elevation', 'Avalanche', 'Filter'] as const) {
    await viewPicker(page).click()
    const option = viewList(page).getByRole('button', { name, exact: true })
    const line = (await option.getAttribute('aria-pressed')) === 'true' ? null : await size(option)
    await option.click()
    await viewPicker(page).click()
    const filled = await size(option)
    await page.keyboard.press('Escape')
    if (!line) continue
    for (const [i, value] of line.entries()) expect(filled[i]).toBeCloseTo(value, 0)
  }
})

test('Draw and GPX fill while active and keep their size', async ({ page }) => {
  await open(page)
  await expect(icon(draw(page))).toHaveAttribute('data-filled', 'false')
  const drawBox = await box(draw(page))
  await draw(page).click()
  await expect(draw(page)).toHaveAttribute('aria-pressed', 'true')
  await expect(icon(draw(page))).toHaveAttribute('data-filled', 'true')
  expect(await box(draw(page))).toEqual(drawBox)
  // Actions stay line.
  const done = page.getByRole('button', { name: 'Done' })
  await expect(icon(done)).toHaveAttribute('data-filled', 'false')
  await done.click()

  await expect(icon(gpx(page))).toHaveAttribute('data-filled', 'false')
  const gpxBox = await box(gpx(page))
  // A file that cannot be read leaves no line, so the icon stays a line one.
  await page
    .locator('input[type=file]')
    .setInputFiles({ ...GPX, buffer: Buffer.from('not a track') })
  await expect(page.getByRole('alert')).toContainText('GPX')
  await expect(icon(gpx(page))).toHaveAttribute('data-filled', 'false')
  await page.locator('input[type=file]').setInputFiles(GPX)
  await expect(page.getByRole('region', { name: 'Open track' })).toBeVisible()
  await expect(icon(gpx(page))).toHaveAttribute('data-filled', 'true')
  expect(await box(gpx(page))).toEqual(gpxBox)
})

const BARS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 740, height: 700 },
  { width: 768, height: 1024 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]

for (const size of BARS) {
  test(`the top row fits at ${size.width}x${size.height} @light-map`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile !== size.width < 900, 'one project per size')
    await page.setViewportSize(size)
    await open(page)
    await pickView(page, 'Avalanche')
    await page.evaluate(() => document.fonts.ready)
    const search = page.getByRole('button', { name: 'Search' }).or(page.getByRole('combobox'))
    const row = [viewPicker(page), draw(page), gpx(page), search]
    const boxes: number[][] = []
    for (const control of [...row, page.locator('.brand'), page.locator('.compass')]) {
      if (await control.isVisible()) boxes.push(await box(control))
    }
    for (const control of row) await expect(control).toBeVisible()
    for (const [i, [x = 0, y = 0, w = 0, h = 0]] of boxes.entries()) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(size.width)
      for (const [x2 = 0, y2 = 0, w2 = 0, h2 = 0] of boxes.slice(i + 1)) {
        const apart = x + w <= x2 || x2 + w2 <= x || y + h <= y2 || y2 + h2 <= y
        expect(apart, `${boxes.join(' | ')}`).toBe(true)
      }
    }
    for (const control of [viewPicker(page), draw(page), gpx(page)]) {
      const [, , w = 0, h = 0] = await box(control)
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(48)
      // Nothing of the button is cut off.
      expect(await control.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
    }
    await expect(viewPicker(page)).toContainText('Avalanche')
  })
}

test('the credit button has the app "i", with a 48 px target', async ({ page }) => {
  await open(page)
  const button = page.locator('.maplibregl-ctrl-attrib-button')
  const style = await button.evaluate((el) => {
    const own = getComputedStyle(el)
    const after = getComputedStyle(el, '::after')
    return {
      image: own.backgroundImage,
      colour: own.backgroundColor,
      mask: getComputedStyle(el, '::before').maskImage,
      target: el.getBoundingClientRect().width - 2 * Number.parseFloat(after.left),
    }
  })
  expect(style.image).toBe('none')
  expect(style.colour).toBe('rgba(0, 0, 0, 0)')
  expect(style.mask).toContain('svg')
  expect(style.target).toBeGreaterThanOrEqual(48)
})
