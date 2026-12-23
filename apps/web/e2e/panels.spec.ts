import { readFileSync } from 'node:fs'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { mockBulletin, tapRegion } from './bulletin-mock'
import { pickView, viewPicker } from './map-views'
import { ANETO_VIEW, mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'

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
  await page.locator('input[type=file]').setInputFiles(gpx())
  await expect(line(page)).toBeVisible()
  const toggle = line(page).getByRole('button', { name: 'Charts and trim' })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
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

const nameOf = (control: Locator) =>
  control.evaluate(
    (element) =>
      element.getAttribute('aria-label') ?? element.textContent?.trim() ?? element.className,
  )

test.beforeEach(async ({ page }) => {
  test.setTimeout(240_000)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
})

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
    await button.click()
    await expect(text).toBeHidden()
  }

  test('slope legend: only the warning and the bulletins stay', async ({ page }) => {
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

  test('elevation legend: the shading note and the source', async ({ page }) => {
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
    await opens(page, line(page), 'Chart details', 'Terrain slope estimated from Mapterhorn')
    await opens(page, line(page), 'Chart details', SHORT_FACES)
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

  test('a phone: the chart details are whole, never cut by the panel', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone layout')
    await mockSlopedDem(page)
    for (const [width, height] of [
      [390, 844],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page, '/')
      await pickView(page, 'Slope')
      await openLine(page)
      await line(page).getByRole('button', { name: 'Chart details' }).click()
      for (const detail of ['Terrain slope estimated from Mapterhorn', SHORT_FACES]) {
        await expect(line(page).getByText(detail)).toBeInViewport({ ratio: 1 })
      }
    }
  })

  test('the strip over the charts is in use before they are touched', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page, '/')
    await openLine(page)
    const readout = line(page).locator('.profile__readout')
    await expect(readout).toContainText(/0\.00 km.*Terrain/s)
    await expect(page.locator('.track-mark')).toHaveCount(0)
    const size = () => line(page).evaluate((panel) => panel.getBoundingClientRect().height)
    const before = await size()
    await line(page).getByRole('slider', { name: 'Line profile' }).focus()
    await page.keyboard.press('PageUp')
    await expect(page.locator('.track-mark')).toBeVisible()
    expect(await size()).toBe(before)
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
    test(`a button shrinks while pressed, with motion ${reducedMotion}`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion })
      await open(page)
      await pickView(page, 'Slope')
      for (const control of [
        viewPicker(page),
        slope(page).getByRole('button', { name: 'Slope details' }),
        page.locator('.compass'),
        page.locator('.maplibregl-ctrl-attrib-button'),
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
    await page.getByRole('button', { name: 'Draw', exact: true }).click()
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
      if ((await control.count()) && (await control.isVisible()))
        await control.scrollIntoViewIfNeeded()
      const before = (await boxes(page))[id]
      // Gone with what an earlier click closed, or made anew, as the credit is with its sources.
      if (!before || !(await control.isEnabled())) continue
      const name = await nameOf(control)
      // These open or close their own panel. The charts also scroll it, to come into view.
      if (/Remove line|^Done$|^Clear$|Close search|^Charts/.test(name)) continue
      await control.click({ timeout: 10_000 })
      const after = (await boxes(page))[id]
      if (after && after !== before) failures.push(`${name}: ${before} to ${after}`)
      await page.keyboard.press('Escape')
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
        panel !== element &&
        ((mine.top >= its.top + radius && mine.bottom <= its.bottom - radius) ||
          mine.right <= its.right - radius)
      found.push({ name: element.className, clear })
    }
    return found
  })

async function expectClearCorners(page: Page, scroller: string) {
  await expect
    .poll(async () => (await onCorners(page)).map((s) => s.name).join(), { timeout: 30_000 })
    .toContain(scroller)
  expect((await onCorners(page)).filter((s) => !s.clear)).toEqual([])
}

test.describe('no scrollbar on a rounded corner', () => {
  for (const size of [...WIDTHS, { width: 844, height: 390 }, { width: 568, height: 320 }]) {
    const at = `${size.width}x${size.height}`

    test(`search results, the credit and an open line at ${at}`, async ({ page, isMobile }) => {
      test.skip(isMobile !== size.width < 900, 'one project per size')
      await page.setViewportSize(size)
      await mockSlopedDem(page)
      await page.route('**/photon.komoot.io/api**', (route) =>
        route.fulfill({
          contentType: 'application/json',
          headers: { 'access-control-allow-origin': '*' },
          body: readFileSync(new URL(PHOTON, import.meta.url), 'utf8'),
        }),
      )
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
      await expectClearCorners(page, 'track-panel__body')
    })

    test(`the avalanche legend and the region card at ${at}`, async ({ page, isMobile }) => {
      test.skip(isMobile !== size.width < 900, 'one project per size')
      await page.setViewportSize(size)
      await mockBulletin(page, { now: '2026-12-22T18:30:00+01:00' })
      await open(page, '/#8/42.65/0.8')
      await pickView(page, 'Avalanche')
      if (size.width < 720 && size.height > 500) {
        await page.locator('input[type=file]').setInputFiles(gpx())
        await expectClearCorners(page, 'legend__scroll')
        await page.getByRole('button', { name: 'Remove line' }).click()
        await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.8, 42.65], zoom: 8 }))
      }
      if (size.height <= 500) await expectClearCorners(page, 'legend__scroll')
      await tapRegion(page, 'ES-CT-RF')
      await expectClearCorners(page, 'region-card__body')
    })
  }
})
