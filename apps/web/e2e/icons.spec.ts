import { pickView, VIEWS, viewList, viewPicker } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'
import {
  atDesk,
  expect,
  keepPicture,
  type Locator,
  openGpx,
  type Page,
  SHEET,
  showLineButtons,
  sizeTag,
  test,
} from './test'

test.use({ map: 'light' })

// Cards #265 and #258: one set of icons, with full shapes for the views (#518), a top row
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

test('each view has its full icon, and the state is in the button', async ({ page }) => {
  await open(page)
  await pickView(page, 'Slope')
  await expect(icon(viewPicker(page))).toHaveAttribute('data-icon', 'slope')
  await viewPicker(page).click()
  await expect(viewPicker(page)).toHaveAttribute('aria-expanded', 'true')
  const options = viewList(page).getByRole('button')
  await expect(options.locator('svg[data-filled="true"]')).toHaveCount(VIEWS.length)
  await expect(viewList(page).locator('[aria-pressed="true"]')).toHaveText('Slope')
  await expect(page.getByRole('link', { name: 'Ubac, home' })).toHaveCount(0)
})

test('the view that is on stands out in forced colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await open(page)
  await viewPicker(page).click()
  const grounds = await viewList(page)
    .getByRole('button')
    .evaluateAll((all) => all.map((button) => getComputedStyle(button).backgroundColor))
  const [on, ...others] = grounds
  expect(others).toHaveLength(VIEWS.length - 1)
  expect(others).not.toContain(on)
})

test('Draw and GPX fill while active and keep their size', async ({ page }) => {
  await open(page)
  await showLineButtons(page)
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
  await openGpx(page, { ...GPX, buffer: Buffer.from('not a track') })
  await expect(page.getByRole('alert')).toContainText('GPX')
  await expect(icon(gpx(page))).toHaveAttribute('data-filled', 'false')
  await openGpx(page, GPX)
  await expect(page.getByRole('region', { name: 'Open track' })).toBeVisible()
  await expect(icon(gpx(page))).toHaveAttribute('data-filled', 'true')
  expect(await box(gpx(page))).toEqual(gpxBox)
})

const BARS = [
  { width: 320, height: 568 },
  { width: 341, height: 700 },
  { width: 360, height: 740 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 451, height: 800 },
  { width: 667, height: 375 },
  { width: 740, height: 700 },
  { width: 768, height: 1024 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
]

/** The margin at each side of the top row. */
const EDGE = 16

for (const size of BARS) {
  test(`the top row fits at ${size.width}x${size.height} @light-map`, {
    tag: sizeTag(size.width < 900),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page)
    const search = page.getByRole('button', { name: 'Search' }).or(page.getByRole('combobox'))
    // On a computer they are in the tab of the line.
    const line = atDesk(page) ? [] : [draw(page), gpx(page)]
    const row = [viewPicker(page), ...line, search]
    const places: string[] = []
    // The two longest names.
    for (const name of ['Elevation', 'Avalanche'] as const) {
      await pickView(page, name)
      await page.evaluate(() => document.fonts.ready)
      const boxes: number[][] = []
      for (const control of [...row, page.locator('.compass')]) {
        if (await control.isVisible()) boxes.push(await box(control))
      }
      for (const control of row) await expect(control).toBeVisible()
      // The row starts at the margin, and the view keeps its icon and its chevron.
      // On a computer it is just inside the panel, which does.
      const [start = 0] = await box(atDesk(page) ? page.locator(SHEET) : viewPicker(page))
      expect(start).toBe(EDGE)
      const drawn = viewPicker(page).locator('svg[data-icon]')
      await expect(drawn).toHaveCount(2)
      for (const svg of await drawn.all()) await expect(svg).toBeVisible()
      for (const [i, [x = 0, y = 0, w = 0, h = 0]] of boxes.entries()) {
        expect(x).toBeGreaterThanOrEqual(EDGE)
        expect(x + w, `${name}: ${boxes.join(' | ')}`).toBeLessThanOrEqual(size.width - EDGE)
        for (const [x2 = 0, y2 = 0, w2 = 0, h2 = 0] of boxes.slice(i + 1)) {
          const apart = x + w <= x2 || x2 + w2 <= x || y + h <= y2 || y2 + h2 <= y
          expect(apart, `${boxes.join(' | ')}`).toBe(true)
        }
      }
      for (const control of [viewPicker(page), ...line]) {
        const [, , w = 0, h = 0] = await box(control)
        expect(Math.min(w, h)).toBeGreaterThanOrEqual(48)
        // Nothing of the button is cut off.
        // Polled: the font of a name just chosen can arrive after the button is measured.
        await expect
          .poll(() => control.evaluate((el) => el.scrollWidth - el.clientWidth))
          .toBeLessThanOrEqual(0)
      }
      await expect(viewPicker(page).getByText(name, { exact: true })).toBeVisible()
    }
    // A view with a short name moves nothing.
    // On a computer nothing is beside the view picker, which is as wide as its name.
    const fixed = atDesk(page) ? [search] : [viewPicker(page), ...line]
    for (const control of fixed) places.push((await box(control)).join())
    await pickView(page, 'Relief')
    for (const [i, control] of fixed.entries()) {
      expect((await box(control)).join()).toBe(places[i])
    }
  })
}

for (const width of [320, 341, 360, 375, 390]) {
  test(`the drawing tools keep to one row at ${width} @light-map`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone')
    await page.setViewportSize({ width, height: 800 })
    await open(page)
    await draw(page).click()
    const tools = page.locator('.draw-tools__button')
    await expect(tools).toHaveCount(5)
    const row = await tools.evaluateAll((all) =>
      all.map((b) => {
        const { top, right, width: across, height } = b.getBoundingClientRect()
        const spills = [b.scrollWidth - b.clientWidth, b.scrollHeight - b.clientHeight]
        return { top, right, size: Math.round(Math.min(across, height)), spills }
      }),
    )
    expect(new Set(row.map((b) => b.top)).size).toBe(1)
    for (const button of row) {
      expect(button.size).toBeGreaterThanOrEqual(48)
      expect(button.right).toBeLessThanOrEqual(width)
      expect(button.spills).toEqual([0, 0])
    }
    await keepPicture(page, `tools-${width}`)
  })
}

const creditButton = (page: Page) => page.locator('.maplibregl-ctrl-attrib-button')

/** Which of the points of a 48 px square on the button, and of each link, take their own press. */
const presses = (page: Page) =>
  creditButton(page).evaluate((button) => {
    const { x, y, width, height } = button.getBoundingClientRect()
    // The square the styles draw around the 24 px button.
    const after = getComputedStyle(button, '::after')
    const left = x + Number.parseFloat(after.left)
    const top = y + Number.parseFloat(after.top)
    const right = x + width - Number.parseFloat(after.right)
    const bottom = y + height - Number.parseFloat(after.bottom)
    let missed = 0
    for (const px of [left + 1, (left + right) / 2, right - 1]) {
      for (const py of [top + 1, (top + bottom) / 2, bottom - 1]) {
        if (document.elementFromPoint(px, py) !== button) missed++
      }
    }
    const covered: string[] = []
    for (const link of document.querySelectorAll<HTMLElement>('.maplibregl-ctrl-attrib-inner a')) {
      if (!link.checkVisibility()) continue
      for (const rect of link.getClientRects()) {
        for (const px of [rect.left + 1, rect.right - 1]) {
          const hit = document.elementFromPoint(px, rect.top + rect.height / 2)
          if (hit === button) covered.push(link.textContent ?? '')
        }
      }
    }
    return { size: [right - left, bottom - top], missed, covered }
  })

test('the credit button has the app "i", with a 48 px target that covers no link', async ({
  page,
}) => {
  await open(page)
  const button = creditButton(page)
  const style = await button.evaluate((el) => ({
    image: getComputedStyle(el).backgroundImage,
    colour: getComputedStyle(el).backgroundColor,
    mask: getComputedStyle(el, '::before').maskImage,
  }))
  expect(style.image).toBe('none')
  expect(style.colour).toBe('rgba(0, 0, 0, 0)')
  expect(style.mask).toContain('svg')
  // Open as the map loads, and again once folded.
  const inner = page.locator('.maplibregl-ctrl-attrib-inner')
  await expect(inner).toBeVisible()
  expect(await presses(page)).toEqual({ size: [48, 48], missed: 0, covered: [] })
  await expect(inner).toBeHidden({ timeout: 60_000 })
  expect(await presses(page)).toEqual({ size: [48, 48], missed: 0, covered: [] })
})

test('the "i" of the credit is painted in forced colours', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' })
  await open(page)
  const [mark, ground] = await creditButton(page).evaluate((el) => [
    getComputedStyle(el, '::before').backgroundColor,
    getComputedStyle(document.body).backgroundColor,
  ])
  expect(mark).not.toBe(ground)
  // Folded, it lies on the map, which can be as dark as the mark.
  await expect(creditButton(page)).toHaveCSS('background-color', ground as string)
  await keepPicture(page, 'credit')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the contour switch says whether it is on in ${colorScheme} forced colours`, async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce', colorScheme })
    await open(page)
    await viewPicker(page).click()
    const contours = page.getByRole('switch', { name: 'Contour lines' })
    const drawn = () =>
      contours.locator('.view-picker__knob').evaluate((track) => {
        const { backgroundColor, outlineColor, outlineStyle } = getComputedStyle(track)
        const knob = getComputedStyle(track, '::after').backgroundColor
        return { track: backgroundColor, edge: outlineColor, line: outlineStyle, knob }
      })
    const off = await drawn()
    expect(off.knob).not.toBe(off.track)
    // All that sets the track apart from the list while it is off.
    expect(off.line).toBe('solid')
    expect(off.edge).not.toBe(off.track)
    await contours.click()
    await expect(contours).toHaveAttribute('aria-checked', 'true')
    const on = await drawn()
    expect(on.knob).not.toBe(on.track)
    expect(on.track).not.toBe(off.track)
    await keepPicture(page, `contours-${colorScheme}`)
  })
}

test('the open view list is above the open credit on a phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone')
  await open(page)
  await pickView(page, 'Avalanche')
  await creditButton(page).click()
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeVisible()
  await viewPicker(page).click()
  // The whole list, with the switch under the views.
  const under = await page.locator('.view-picker__list').evaluate((list) => {
    const { left, top, width, height } = list.getBoundingClientRect()
    let outside = 0
    for (let x = left + 8; x < left + width - 8; x += 8) {
      for (let y = top + 8; y < top + height - 8; y += 8) {
        if (!list.contains(document.elementFromPoint(x, y))) outside++
      }
    }
    // What is under it does not show through: nothing of it is mixed into its ground.
    return { outside, ground: getComputedStyle(list).backgroundColor }
  })
  expect(under.outside).toBe(0)
  expect(under.ground).toMatch(/^rgb\(/)
})
