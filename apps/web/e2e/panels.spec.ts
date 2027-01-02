import { readFileSync } from 'node:fs'
import { mockBulletin, tapRegion } from './bulletin-mock'
import { pickView, viewPicker } from './map-views'
import { ANETO_VIEW, mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import {
  closeFilter,
  expect,
  frameDrawn,
  inSheet,
  type Locator,
  lowerSheet,
  openGpx,
  type Page,
  pressDraw,
  showCharts,
  sizeTag,
  test,
} from './test'

test.use({ map: 'light' })

// Card #241: panels show only what is needed, and controls respond when pressed. Details sit
// behind an "i", a pressed button shrinks, no button changes place when clicked, and no scrollbar
// runs over a rounded corner.

const PHOTON = '../../../packages/map-engine/src/geocode/fixtures/photon-ordino-arcalis.json'
const DANGER = 'Slope is not avalanche danger.'
const SHORT_FACES = 'Short steep faces can read flatter than they are.'
const WIDTHS = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
]

/** An iPhone 13 with the bars of Safari on screen. */
const IPHONE = { width: 390, height: 699 }

const slope = (page: Page) => page.getByRole('region', { name: 'Slope legend' })
const elevation = (page: Page) => page.getByRole('region', { name: 'Elevation legend' })
const line = (page: Page) => page.getByRole('region', { name: 'Open track' })

function gpx() {
  const points = [20, 180, 280, 380, 500, 640]
    .map((row) => {
      const [lng, lat] = at(row)
      return `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"></trkpt>`
    })
    .join('')
  return {
    name: 'line.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      `<gpx version="1.1" creator="test"><trk><name>Test line</name><trkseg>${points}</trkseg></trk></gpx>`,
    ),
  }
}

async function open(page: Page, hash = `/#16/${ANETO_VIEW[1]}/${ANETO_VIEW[0]}/0/0`) {
  await page.goto(hash)
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
}

async function openLine(page: Page) {
  await openGpx(page, gpx())
  await expect(line(page)).toBeVisible()
  await showCharts(page)
  await expect(line(page).getByRole('slider', { name: 'Line profile' })).toBeVisible({
    timeout: 60_000,
  })
}

/** Where every visible button is, once the page holds still. */
async function boxes(page: Page) {
  const read = () =>
    page.evaluate(() => {
      const found: Record<string, string> = {}
      const all = document.querySelectorAll<HTMLElement>('button, summary, .segmented__item')
      for (const [i, element] of all.entries()) {
        if (!element.checkVisibility({ visibilityProperty: true })) continue
        element.dataset.ctl ??= `${i}-${Math.random().toString(36).slice(2, 7)}`
        const { x, y, width, height } = element.getBoundingClientRect()
        found[element.dataset.ctl] = [x, y, width, height].map(Math.round).join(' ')
      }
      return found
    })
  let last = await read()
  await expect
    .poll(
      async () => {
        const next = await read()
        const still = JSON.stringify(next) === JSON.stringify(last)
        last = next
        return still
      },
      { intervals: [250], timeout: 30_000 },
    )
    .toBe(true)
  return last
}

const onTop = (control: Locator) =>
  control.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect()
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  })

const nameOf = (control: Locator) =>
  control.evaluate(
    (element) =>
      element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.className,
  )

const mockSearch = (page: Page) =>
  page.route('**/photon.komoot.io/api**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: readFileSync(new URL(PHOTON, import.meta.url), 'utf8'),
    }),
  )

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
})

/** Only a low screen has an "i" in its legends: the panel with tabs shows the details higher up. */
const lowScreen = (page: Page, isMobile = false) =>
  page.setViewportSize(isMobile ? { width: 844, height: 390 } : { width: 1280, height: 480 })

/** The "i" of Slope. */
async function anInfo(page: Page, isMobile: boolean) {
  await lowScreen(page, isMobile)
  return slope(page).getByRole('button', { name: 'Slope details' })
}

test.describe('details behind an "i"', () => {
  /** The button, closed: the details hidden. Open: shown, and no button has moved. */
  async function opens(page: Page, panel: Locator, name: string, detail: string) {
    const button = panel.getByRole('button', { name })
    const text = panel.getByText(detail)
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(text).toBeHidden()
    const id = await button.getAttribute('aria-controls')
    await expect(page.locator(`#${id}`)).toHaveCount(1)
    const size = await button.boundingBox()
    expect(Math.min(size?.width ?? 0, size?.height ?? 0)).toBeGreaterThanOrEqual(44)
    // Playwright would scroll a panel to reach it, which is not the click moving it.
    await button.scrollIntoViewIfNeeded()
    const before = await boxes(page)
    await button.click()
    await expect(button).toHaveAttribute('aria-expanded', 'true')
    await expect(text).toBeVisible()
    await expect(text).toBeInViewport({ ratio: 1 })
    expect(await boxes(page)).toEqual(before)
    await page.keyboard.press('Escape')
    await expect(text).toBeHidden()
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    await expect(button).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(text).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(text).toBeHidden()
  }

  test('a mouse opens it by passing over it, and can reach what it says', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a finger has no hover')
    await open(page)
    await pickView(page, 'Slope')
    const button = await anInfo(page, false)
    const text = slope(page).getByText(SHORT_FACES)
    await button.hover()
    await expect(text).toBeVisible()
    // A click out of habit does not close it.
    await button.click()
    await expect(text).toBeVisible()
    await text.hover()
    await expect(text).toBeVisible()
    await page.mouse.move(700, 250)
    await expect(text).toBeHidden()
  })

  test('a tap opens it and closes it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch')
    await open(page)
    await pickView(page, 'Slope')
    const button = await anInfo(page, true)
    const text = slope(page).locator('.info__panel').getByText(SHORT_FACES)
    await button.tap()
    await expect(text).toBeVisible()
    await button.tap()
    await expect(text).toBeHidden()
  })

  test('slope legend: only the warning and the bulletins stay', {
    tag: '@computer-size',
  }, async ({ page }) => {
    await lowScreen(page)
    await open(page)
    await pickView(page, 'Slope')
    await expect(slope(page)).toHaveAttribute('data-source', 'known', { timeout: 30_000 })
    await expect(slope(page).getByText(DANGER)).toBeVisible()
    await expect(slope(page).getByRole('link', { name: 'Avalanche bulletins' })).toBeVisible()
    for (const detail of [SHORT_FACES, 'Slope from', 'is not painted', 'Elevation data']) {
      await expect(slope(page).getByText(detail)).toBeHidden()
    }
    await expect(slope(page).getByRole('button', { name: 'Details' })).toHaveCount(1)
    for (const detail of [SHORT_FACES, 'Slope from', 'is not painted', 'Elevation data']) {
      await opens(page, slope(page), 'Slope details', detail)
    }
  })

  test('slope legend: missing data is said without opening anything', async ({ page }) => {
    await open(page, `/#8/${ANETO_VIEW[1]}/${ANETO_VIEW[0]}`)
    await pickView(page, 'Slope')
    await expect(slope(page).getByText('Zoom in to see slope')).toBeVisible()
  })

  test('elevation legend: the shading note and the source', {
    tag: '@computer-size',
  }, async ({ page }) => {
    await lowScreen(page)
    await open(page)
    await pickView(page, 'Elevation')
    await opens(page, elevation(page), 'Elevation details', 'Shading shows relief')
    await opens(page, elevation(page), 'Elevation details', 'Elevation data: Mapterhorn.')
  })

  test('the charts of a line: the sources; missing data stays on screen', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page, '/')
    await openLine(page)
    await expect(line(page).getByText(DANGER)).toBeVisible()
    await expect(line(page).getByText('No terrain data for part of the line')).toBeVisible()
    for (const detail of ['Terrain slope estimated from Mapterhorn', SHORT_FACES]) {
      if (inSheet(page)) await expect(line(page).getByText(detail)).toBeVisible()
      else await opens(page, line(page), 'Chart details', detail)
    }
  })

  test('a phone held sideways: open details cover no warning', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout')
    for (const [width, height] of [
      [844, 390],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page)
      for (const [view, panel, name] of [
        ['Slope', slope(page), 'Slope details'],
        ['Elevation', elevation(page), 'Elevation details'],
      ] as const) {
        await pickView(page, view)
        await panel.getByRole('button', { name }).click()
        const details = panel.locator('.info__panel')
        await expect(details).toBeInViewport({ ratio: 1 })
        const mine = await details.boundingBox()
        const legend = await panel.boundingBox()
        if (!mine || !legend) throw new Error('not on screen')
        // Beside the legend, so nothing of it is covered.
        expect(mine.x).toBeGreaterThanOrEqual(legend.x + legend.width)
      }
    }
  })

  test('a small phone: the chart details cover no notice of the legend', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone layout')
    await mockSlopedDem(page)
    // Held upright there is no "i": the details are in the sheet.
    for (const [width, height] of [
      [667, 375],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page, '/')
      await pickView(page, 'Slope')
      await openLine(page)
      const button = line(page).getByRole('button', { name: 'Chart details' })
      await button.scrollIntoViewIfNeeded()
      await button.click()
      const detail = line(page).getByText(SHORT_FACES)
      await detail.scrollIntoViewIfNeeded()
      await expect(detail).toBeInViewport()
      for (const [zoom, status] of [
        [8, 'Zoom in to see slope'],
        [14, 'No slope data here yet'],
      ] as const) {
        await page.evaluate((z) => window.__ubacMap?.jumpTo({ center: [3, 45], zoom: z }), zoom)
        await expect(slope(page).getByText(status)).toBeVisible({ timeout: 30_000 })
        for (const text of [status, DANGER]) {
          // What is painted over the notice, at its start, middle and end.
          const covered = await slope(page)
            .getByText(text)
            .evaluate((notice) => {
              const range = document.createRange()
              range.selectNodeContents(notice)
              const box = range.getBoundingClientRect()
              return [box.left + 2, box.left + box.width / 2, box.right - 2].some((x) =>
                document
                  .elementFromPoint(x, box.top + box.height / 2)
                  ?.closest('.info__panel, .track-panel'),
              )
            })
          expect(covered, `${text} at ${width}x${height}`).toBe(false)
        }
      }
    }
  })

  test('a tap closes it though Safari says it is a mouse, and so does one on the map', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'touch')
    // The "i" of the filter: held upright, a phone has none on the sheet of a view.
    await page.setViewportSize({ width: 844, height: 390 })
    await open(page)
    await pickView(page, 'Filter')
    // What Safari can say of a tap.
    const tap = (selector: string) =>
      page.locator(selector).evaluate((element) => {
        for (const type of ['pointerenter', 'pointerleave', 'click']) {
          const detail = type === 'click' ? 1 : 0
          const init = { pointerType: 'mouse', bubbles: type === 'click', cancelable: true, detail }
          element.dispatchEvent(new PointerEvent(type, init))
        }
      })
    const button = page.getByRole('button', { name: 'Filter details' })
    for (const expanded of ['true', 'false', 'true']) {
      await tap('.filter .info__button')
      await expect(button).toHaveAttribute('aria-expanded', expanded)
    }
    await page.touchscreen.tap(150, 200)
    await expect(button).toHaveAttribute('aria-expanded', 'false')
    // That tap read no point.
    await expect(page.locator('.readout__card')).toHaveCount(0)
    await page.setViewportSize(IPHONE)
    await closeFilter(page)
    const credit = page.locator('.maplibregl-ctrl-attrib')
    await expect(credit).not.toHaveClass(/compact-show/)
    await tap('.maplibregl-ctrl-attrib-button')
    await expect(credit).toHaveClass(/compact-show/)
    await tap('.maplibregl-ctrl-attrib-button')
    await expect(credit).not.toHaveClass(/compact-show/)
  })

  test('a phone: the "i" of the map is in the corner', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout')
    await page.setViewportSize(IPHONE)
    await open(page)
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/compact-show/)
    const credit = page.locator('.maplibregl-ctrl-attrib-inner')
    for (const size of [IPHONE, { width: 360, height: 640 }]) {
      await page.setViewportSize(size)
      await frameDrawn(page)
      // Open, its text covers neither the low sheet nor the "i".
      const folded = await page.locator('.maplibregl-ctrl-attrib-button').boundingBox()
      await page.locator('.maplibregl-ctrl-attrib-button').tap()
      await expect(credit).toBeInViewport({ ratio: 1 })
      const text = await credit.boundingBox()
      const top = await page.locator('.view-sheet__head').boundingBox()
      expect((text?.y ?? 0) + (text?.height ?? 0)).toBeLessThanOrEqual(top?.y ?? 0)
      expect(await page.locator('.maplibregl-ctrl-attrib-button').boundingBox()).toEqual(folded)
      await page.locator('.maplibregl-ctrl-attrib-button').tap()
      await expect(credit).toBeHidden()
      const i = await page.locator('.maplibregl-ctrl-attrib-button').boundingBox()
      const sheet = await page.locator('.view-sheet__head').boundingBox()
      if (!i || !sheet) throw new Error('not on screen')
      // At the right edge, just over the low sheet.
      expect(size.width - (i.x + i.width)).toBeLessThanOrEqual(12)
      expect(sheet.y - (i.y + i.height)).toBeGreaterThanOrEqual(0)
      expect(sheet.y - (i.y + i.height)).toBeLessThanOrEqual(32)
    }
  })

  test('Escape in the search leaves the "i" and the focus alone', async ({ page, isMobile }) => {
    await mockSearch(page)
    await open(page)
    await pickView(page, 'Slope')
    const button = await anInfo(page, isMobile)
    // By keyboard: a mouse that leaves it closes it.
    await button.press('Enter')
    const search = page.locator('.search__open')
    if (await search.isVisible()) await search.press('Enter')
    const field = page.getByRole('combobox')
    await field.fill('Ordino')
    await expect(page.getByRole('listbox')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toBeHidden()
    // The focus stays with the search: the field, or on a phone what the field folds into.
    expect(await page.evaluate(() => !!document.activeElement?.closest('.search'))).toBe(true)
    await expect(button).toHaveAttribute('aria-expanded', 'true')
  })

  test('with two "i"s open, Escape closes the one opened first after a new render', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'on a phone the two panels are not on screen together')
    await lowScreen(page)
    await open(page)
    await pickView(page, 'Slope')
    await openLine(page)
    const first = slope(page).getByRole('button', { name: 'Slope details' })
    const second = line(page).getByRole('button', { name: 'Chart details' })
    // By keyboard: a mouse that leaves the first closes it.
    await first.press('Enter')
    await second.press('Enter')
    // Zoomed out, the legend renders again, with a new callback for its "i".
    await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 9 }))
    await expect(slope(page).getByRole('status')).toHaveText('Zoom in to see slope')
    await page.keyboard.press('Escape')
    await expect(first).toHaveAttribute('aria-expanded', 'false')
    await expect(second).toHaveAttribute('aria-expanded', 'true')
  })

  test('the strip over the charts reads the start, and says so until touched', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page, '/')
    await openLine(page)
    const readout = line(page).locator('.profile__readout span')
    const cursor = line(page).locator('.chart__cursor')
    await expect(readout.first()).toHaveText('Start 0.00 km')
    await expect(cursor).toBeVisible()
    await expect(page.locator('.track-mark')).toHaveCount(0)
    const measure = () =>
      line(page).evaluate((panel) =>
        [panel, ...panel.querySelectorAll('.profile__readout span')].map((element) => {
          const { x, y, height } = element.getBoundingClientRect()
          return [x, y, height].map(Math.round).join(' ')
        }),
      )
    const before = await measure()
    // Home stays on the start: only the word goes. Focused without the browser's scroll to it, which
    // moves the panel's content on a phone and is not what is measured.
    await line(page)
      .getByRole('slider', { name: 'Line profile' })
      .evaluate((slider: SVGElement | HTMLElement) => slider.focus({ preventScroll: true }))
    await page.keyboard.press('Home')
    await expect(readout.first()).toHaveText('0.00 km')
    await expect(page.locator('.track-mark')).toBeVisible()
    expect(await measure()).toEqual(before)
  })
})

test.describe('pressed controls', () => {
  const scale = (control: Locator, pseudo?: string) =>
    control.evaluate((element, part) => getComputedStyle(element, part).scale, pseudo)

  async function press(page: Page, control: Locator) {
    const box = await control.boundingBox()
    if (!box) throw new Error('the control is not on screen')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
  }

  for (const [reducedMotion, expected] of [
    ['no-preference', '0.97'],
    ['reduce', 'none'],
  ] as const) {
    test(`a button shrinks while pressed, with motion ${reducedMotion}`, async ({
      page,
      isMobile,
    }) => {
      await page.emulateMedia({ reducedMotion })
      await open(page)
      await pickView(page, 'Slope')
      for (const control of [
        viewPicker(page),
        page.locator('.compass'),
        page.locator('.maplibregl-ctrl-attrib-button'),
        // Last: pressed, the handle of a phone's sheet raises it over the others.
        slope(page).getByRole('button', {
          name: isMobile ? 'Change the height of the panel' : 'More about this view',
        }),
      ]) {
        await press(page, control)
        await expect.poll(() => scale(control), await nameOf(control)).toBe(expected)
        await page.mouse.up()
        await page.keyboard.press('Escape')
      }
    })
  }

  test('a handle of a drawn line shrinks without moving', async ({ page, isMobile }) => {
    test.skip(isMobile, 'mouse')
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await mockSlopedDem(page)
    const [lng, lat] = at(250)
    await open(page, `/#14/${lat.toFixed(5)}/${lng.toFixed(5)}`)
    await pressDraw(page)
    await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded(), undefined, {
      timeout: 60_000,
    })
    await page.mouse.click(600, 450)
    const handle = page.locator('.draw-point')
    await expect(handle).toHaveCount(1)
    const before = await handle.boundingBox()
    await press(page, handle)
    await expect.poll(() => scale(handle, '::after')).toBe('0.97')
    expect(await handle.boundingBox()).toEqual(before)
    await page.mouse.up()
  })
})

test.describe('no button changes place when clicked', () => {
  test.skip(({ isMobile }) => isMobile, 'the widths are set here')

  /** Clicks each button there is, and says which of them is somewhere else afterwards. */
  async function moved(page: Page, restore: () => Promise<void>) {
    const failures: string[] = []
    const ids = Object.keys(await boxes(page))
    for (const id of ids) {
      const control = page.locator(`[data-ctl="${id}"]`)
      // Playwright would scroll a panel to reach it, which is not the click moving it.
      // Not waiting: the credit is made anew with its sources, and may be gone by now.
      await control.evaluateAll(([element]) => element?.scrollIntoView({ block: 'nearest' }))
      const before = (await boxes(page))[id]
      // Gone with what an earlier click closed, or made anew, as the credit is with its sources.
      if (!before || !(await control.isEnabled())) continue
      const name = await nameOf(control)
      // The handle of a sheet moves with it: that is what it is pressed for (spec 022).
      if (name === 'Change the height of the panel') continue
      // Nor can what it covers be pressed.
      if (inSheet(page) && !(await onTop(control))) continue
      // These open or close their own panel, and the name of a place raises the sheet. The charts
      // also scroll it, to come into view, and so does the steepest place, which is shown on them.
      if (/Remove line|^Done$|^Clear$|Close search|^Charts|^Steepest|^Save this place$/.test(name))
        continue
      try {
        await control.click({ timeout: 30_000 })
      } catch (error) {
        // The credit was made anew between the check and the click: there is nothing to compare.
        if (await control.count()) throw error
        continue
      }
      const after = (await boxes(page))[id]
      // A region flight left running makes every later click slow on a machine with no GPU.
      await page.evaluate(() => window.__ubacMap?.stop())
      if (after && after !== before) failures.push(`${name}: ${before} to ${after}`)
      // Its dialog is downloaded on demand, and would open after the Escape meant to close it.
      const dialog = page.locator('.video-dialog')
      if (name === 'Make a video, poster or card') await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await restore()
    }
    return failures
  }

  for (const size of WIDTHS) {
    for (const view of ['Relief', 'Slope', 'Elevation', 'Avalanche'] as const) {
      test(`in ${view} at ${size.width}`, async ({ page }) => {
        await page.setViewportSize(size)
        if (view === 'Avalanche') await mockBulletin(page)
        await open(page, view === 'Avalanche' ? '/#8/42.65/0.8' : undefined)
        await pickView(page, view)
        const restore = async () => {
          if (!(await viewPicker(page).textContent())?.includes(view)) await pickView(page, view)
        }
        expect(await moved(page, restore)).toEqual([])
      })
    }

    test(`with a line open at ${size.width}`, async ({ page }) => {
      await page.setViewportSize(size)
      await mockSlopedDem(page)
      await open(page, '/')
      await pickView(page, 'Slope')
      await openLine(page)
      // The panel, and the credit under it on a phone, grow until the line has been read.
      await page.waitForFunction(
        () => window.__ubacMap?.areTilesLoaded() && !window.__ubacMap.isMoving(),
        undefined,
        { timeout: 60_000 },
      )
      expect(await moved(page, async () => {})).toEqual([])
      if (!inSheet(page)) return
      await lowerSheet(page)
      expect(await moved(page, async () => {})).toEqual([])
    })
  }
})

/** Every element that scrolls keeps the corners of its panel clear: above and below, or aside. */
const onCorners = (page: Page) =>
  page.evaluate(() => {
    const found: { name: string; clear: boolean }[] = []
    for (const element of document.querySelectorAll<HTMLElement>('body *')) {
      if (!/auto|scroll/.test(getComputedStyle(element).overflowY)) continue
      if (!element.checkVisibility()) continue
      let panel: HTMLElement | null = element
      while (panel && !Number.parseFloat(getComputedStyle(panel).borderTopRightRadius))
        panel = panel.parentElement
      if (!panel) continue
      const radius = Number.parseFloat(getComputedStyle(panel).borderTopRightRadius)
      const mine = element.getBoundingClientRect()
      const its = panel.getBoundingClientRect()
      const clear =
        // No bar at all, where the whole panel scrolls.
        getComputedStyle(element).scrollbarWidth === 'none' ||
        (panel !== element &&
          ((mine.top >= its.top + radius && mine.bottom <= its.bottom - radius) ||
            mine.right <= its.right - radius ||
            // The bar itself starts and ends further in than its element.
            Number.parseFloat(getComputedStyle(element, '::-webkit-scrollbar-track').marginTop) >=
              radius))
      found.push({ name: element.className, clear })
    }
    return found
  })

/** How far the bar of a side panel is from the panel's edge. Alex, 2026-12-26: never further in. */
async function expectBarByEdge(page: Page, scroller: string) {
  // Firefox cannot shorten the bar, so there it stays a radius in, clear of the corners.
  if (page.context().browser()?.browserType().name() === 'firefox') return
  const gap = await page.locator(`.${scroller}`).evaluate((element) => {
    const panel = element.closest('.surface') as HTMLElement
    return panel.getBoundingClientRect().right - element.getBoundingClientRect().right
  })
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThanOrEqual(4)
}

async function expectClearCorners(page: Page, scroller: string) {
  await expect
    .poll(async () => (await onCorners(page)).map((s) => s.name).join(), { timeout: 30_000 })
    .toContain(scroller)
  expect((await onCorners(page)).filter((s) => !s.clear)).toEqual([])
}

test.describe('no scrollbar on a rounded corner', () => {
  for (const size of [...WIDTHS, { width: 844, height: 390 }, { width: 568, height: 320 }]) {
    const at = `${size.width}x${size.height}`

    test(`search results, the credit and an open line at ${at}`, {
      tag: sizeTag(size.width < 900),
    }, async ({ page, isMobile }) => {
      await page.setViewportSize(size)
      await mockSlopedDem(page)
      await mockSearch(page)
      await open(page, '/')
      const search = page.locator('.search__open')
      if (await search.isVisible()) await search.click()
      await page.getByRole('combobox').fill('Ordino')
      await expectClearCorners(page, 'search__scroll')
      await page.keyboard.press('Escape')
      await page.keyboard.press('Escape')
      const back = page.locator('.search__back')
      if (await back.isVisible()) await back.click()
      await openLine(page)
      // The sheet of a phone has no bar of its own, as its legends have none.
      if (inSheet(page)) return
      // On the lowest screens the whole panel scrolls.
      await expectClearCorners(page, size.height > 340 ? 'track-panel__body' : 'track-panel')
      if (!isMobile) await expectBarByEdge(page, 'track-panel__body')
    })

    test(`the filter panel at ${at}`, { tag: sizeTag(size.width < 900) }, async ({
      page,
      isMobile,
    }) => {
      await page.setViewportSize(size)
      await open(page, '/')
      await pickView(page, 'Filter')
      // In the sheet of a phone it is whole, with nothing to scroll.
      if (inSheet(page)) return
      await expectClearCorners(page, 'filter-body')
      if (!isMobile) await expectBarByEdge(page, 'filter-body')
    })

    test(`the avalanche legend and the region card at ${at}`, {
      tag: sizeTag(size.width < 900),
    }, async ({ page, isMobile }) => {
      await page.setViewportSize(size)
      await mockBulletin(page, { now: '2026-12-22T18:30:00+01:00' })
      await open(page, '/#8/42.65/0.8')
      await pickView(page, 'Avalanche')
      // The sheet of an upright phone scrolls with no bar at all (spec 022).
      if (size.width < 720 && size.height > 500) {
        await expect(page.locator('.view-sheet__body')).toHaveCSS('scrollbar-width', 'none')
      }
      if (size.height <= 500) await expectClearCorners(page, 'legend__scroll')
      await tapRegion(page, 'ES-CT-RF')
      await expectClearCorners(page, 'region-card__body')
      if (!isMobile) await expectBarByEdge(page, 'region-card__body')
    })
  }
})
