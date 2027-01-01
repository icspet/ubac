import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { mockBulletin } from './bulletin-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem, VALLEY } from './sloped-dem'
import {
  expect,
  inSheet,
  LEGEND,
  lowerSheet,
  mapSettled,
  type Page,
  showCharts,
  showTab,
  sizeTag,
  switcher,
  test,
} from './test'
import { withoutIce } from './without-ice'

test.use({ map: 'heights' })

// Spec 008 US2 and US3, with spec 004 US2 and US3: the numbers, charts and trim of a line.
// Every file here is invented, over an invented relief.

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))
const AVALANCHE = 'Terrain above and beside the line can avalanche too.'
const NOTE = 'A recorded track says where someone went, not that it can be skied today.'

/** A GPX down the middle of the invented tile and on into ground with no data. */
function gpx({ elevations = false, rows = [20, 180, 280, 380, 500, 640] } = {}) {
  const points = rows
    .map((row, i) => {
      const [lng, lat] = at(row)
      const ele = elevations ? `<ele>${2800 - i * 100}</ele>` : ''
      return `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}">${ele}</trkpt>`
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

const panel = (page: Page) => page.getByRole('region', { name: 'Open track' })
const chart = (page: Page) => panel(page).getByRole('slider', { name: 'Line profile' })
const figure = (page: Page, name: string) =>
  panel(page).locator('.profile__figure', { hasText: name }).locator('dd')
const mark = (page: Page) => page.locator('.track-mark')
const toggle = (page: Page) => panel(page).getByRole('button', { name: 'Charts and trim' })

const MARKED = [30, 35, 40, 45, null]

/** The marked stretches of the line on the map, with the latitude each starts at. */
const marks = (page: Page) =>
  page.evaluate(async () => {
    const source = window.__ubacMap?.getSource('ubac-track-steep') as unknown as
      | {
          getData: () => Promise<{
            features: {
              properties: { slope: number | null }
              geometry: { coordinates: number[][] }
            }[]
          }>
        }
      | undefined
    return ((await source?.getData())?.features ?? []).map(({ properties, geometry }) => ({
      slope: properties.slope,
      from: geometry.coordinates[0]?.[1] ?? 0,
    }))
  })

async function open(page: Page, file = gpx()) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(figure(page, 'Distance')).toBeVisible()
  await showCharts(page)
  await expect(chart(page)).toBeVisible()
  // The credit folds a few seconds after the map loads: look at the lasting state.
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
}

const metres = async (page: Page, name: string) => {
  const text = await figure(page, name).innerText()
  const value = Number.parseFloat(text)
  return text.includes('km') ? value * 1000 : value
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
})

test.describe('line profile', () => {
  test('shows figures, both charts and what they are', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page)
    // 620 rows of about 7 m.
    expect(await metres(page, 'Distance')).toBeGreaterThan(4200)
    expect(await metres(page, 'Distance')).toBeLessThan(4600)
    expect(await metres(page, 'Descent')).toBeGreaterThan(1000)
    expect(await metres(page, 'Ascent')).toBe(0)
    expect(await metres(page, 'Highest')).toBeGreaterThan(await metres(page, 'Lowest'))
    await expect(panel(page)).toContainText('Elevation from the terrain data')
    await expect(panel(page)).toContainText('Height: line gradient.')
    await expect(panel(page)).toContainText('Slope is not avalanche danger.')
    await expect(panel(page)).toContainText('Short steep faces can read flatter than they are.')
    // Behind the "i", which a phone held upright has not: its sheet shows them.
    if (!inSheet(page)) await expect(panel(page).getByText('Short steep faces')).toBeHidden()
    await expect(panel(page).getByRole('link', { name: 'Avalanche bulletins' })).toHaveAttribute(
      'href',
      'https://www.avalanches.org/',
    )
    await expect(panel(page).getByText(AVALANCHE)).toBeVisible()
    await expect(panel(page).getByText(NOTE)).toBeVisible()
    // Stretches of 30 degrees and more in the colours of their classes.
    for (const cls of [30, 35, 40, 45]) {
      await expect(panel(page).locator(`path[data-slope="${cls}"]`)).toHaveAttribute('d', /M/)
    }
    await expect(panel(page).locator('path[data-slope="30"]')).toHaveCSS(
      'stroke',
      'rgb(242, 211, 59)',
    )
    // South of the tile there is no data: a gap, and it says so.
    await expect(panel(page)).toContainText('No terrain data for part of the line')
    await expect(panel(page).locator('path[data-gap]').first()).toHaveAttribute('d', /M/)
    await expect(panel(page)).not.toContainText(/safe|easy|recommended|max(imum)? slope/i)
  })

  test('sums up the terrain under the line, and shows where it is steepest', async ({ page }) => {
    await mockSlopedDem(page)
    // Down the bands of 20, 33, 38, 43 and 48 degrees, all of it with data.
    await open(page, gpx({ rows: [20, 180, 280, 380, 390] }))
    const terrain = panel(page).getByRole('region', { name: 'Terrain under the line' })
    await expect(terrain).toContainText('Terrain dataWhole line')
    await expect(terrain).not.toContainText('≥')
    const [over30, over35] = [await metres(page, '30° or more'), await metres(page, '35° or more')]
    // 240 rows and 140 rows of about 7 m.
    expect(over30).toBeGreaterThan(1600)
    expect(over30).toBeLessThan(1800)
    expect(over35).toBeGreaterThan(920)
    expect(over35).toBeLessThan(1080)
    await expect(terrain).toContainText(/Main aspectS, (9\d|100)% of line/)
    const steepest = terrain.getByRole('button', { name: /^Steepest: 4[78]\.\d° at \d\.\d\d km$/ })
    await steepest.click()
    await expect(mark(page)).toBeVisible()
    const [, degrees, place] = /: (.*)° at (.*)/.exec(await steepest.innerText()) ?? []
    await expect(panel(page).locator('.profile__readout')).toContainText(`${place}`)
    await expect(panel(page).locator('.profile__readout')).toContainText(`Terrain ${degrees}°`)

    // It is that of the line as trimmed.
    await panel(page).getByRole('slider', { name: 'Trim end' }).fill('500')
    await expect.poll(() => metres(page, '35° or more')).toBeLessThan(over35 - 450)
  })

  test('marks the steep stretches on the map, and what has no data', async ({ page }) => {
    await mockBulletin(page)
    await mockSlopedDem(page)
    await open(page)
    // From the top down: the bands of 33, 38, 43 and 48 degrees, then ground with no data.
    await expect.poll(async () => (await marks(page)).map((m) => m.slope)).toEqual(MARKED)
    // The map drops lines shorter than its tolerance when zoomed out, and a steep one must stay.
    const tolerance = await page.evaluate(() => {
      const source = window.__ubacMap?.getStyle().sources['ubac-track-steep']
      return source?.type === 'geojson' ? source.tolerance : undefined
    })
    expect(tolerance).toBe(0)
    const placed = await marks(page)
    const row = (lat: number) => (lat - at(0)[1]) / (at(1)[1] - at(0)[1])
    for (const [i, from] of [150, 250, 300, 350, 512].entries()) {
      expect(Math.abs(row(placed[i]?.from ?? 0) - from), `mark ${i}`).toBeLessThan(6)
    }
    const key = panel(page).locator('.steep-key')
    await expect(key).toContainText('Colours: estimated slope.')
    await expect(key.locator('li')).toHaveText(['Under 30°', '30°', '35°', '40°', '45°', 'No data'])
    // Said once, with the charts open or folded.
    const note = panel(page).getByText('Slope is not avalanche danger.')
    await expect(note).toHaveCount(1)
    // The sheet of a phone has them always open.
    if (!inSheet(page)) await toggle(page).click()
    await expect(note).toHaveCount(1)
  })

  // Among danger levels its colours would read as one of them, and the filter can hide their key.
  test('leaves the line plain in the avalanche view and in the filter', {
    tag: '@light-map',
  }, async ({ page }) => {
    await mockBulletin(page)
    await mockSlopedDem(page)
    await open(page)
    const key = panel(page).locator('.steep-key')
    const note = panel(page).getByText('Slope is not avalanche danger.')
    await expect.poll(async () => (await marks(page)).map((m) => m.slope)).toEqual(MARKED)
    for (const view of ['Avalanche', 'Filter'] as const) {
      await pickView(page, view)
      await showTab(page, 'line')
      await expect.poll(async () => (await marks(page)).length).toBe(0)
      await expect(key).toHaveCount(0)
      // The charts say it, still with their own colours. The filter hides the panel.
      if (view === 'Avalanche') await expect(note).toHaveCount(1)
      await pickView(page, 'Relief')
      await showTab(page, 'line')
      await expect.poll(async () => (await marks(page)).map((m) => m.slope)).toEqual(MARKED)
      await expect(key).toBeVisible()
    }
  })

  test('keeps the key of the colours and its warning in sight on short phones', {
    tag: '@light-map',
  }, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout')
    await mockSlopedDem(page, { coarse: true })
    await open(page)
    const key = panel(page).locator('.steep-key')
    const bulletins = key.getByRole('link', { name: 'Avalanche bulletins' })
    const parts = [
      key.getByText('Slope is not avalanche danger.'),
      key.getByText('Under 30°'),
      key.getByText('No data'),
      key.getByText('Coarser elevation data'),
      panel(page).getByText(AVALANCHE),
    ]
    for (const [width, height] of [
      [320, 568],
      [390, 664],
      [360, 740],
      [390, 844],
      [568, 320],
      [844, 390],
    ] as const) {
      await page.setViewportSize({ width, height })
      for (const state of ['open', 'folded']) {
        // In the sheet the link is with the details.
        for (const part of inSheet(page) ? parts : [...parts, bulletins]) {
          await expect(part, `${state} at ${width}x${height}`).toBeInViewport({ ratio: 1 })
        }
        if (inSheet(page)) break
        // Room is left to read what scrolls, or all of it does.
        const body = await panel(page).locator('.track-panel__body').boundingBox()
        expect(body?.height, `${state} at ${width}x${height}`).toBeGreaterThan(36)
        const remove = panel(page).getByRole('button', { name: 'Remove line' })
        await remove.scrollIntoViewIfNeeded()
        // Not 1: the panel can cut a fraction of a pixel.
        await expect(remove).toBeInViewport({ ratio: 0.95 })
        await toggle(page).click()
        await panel(page).evaluate((element) => element.scrollTo(0, 0))
      }
      if (inSheet(page)) continue
      await key.getByRole('button', { name: 'Chart details' }).click()
      await expect(key.getByText('Short steep faces')).toBeInViewport({ ratio: 1 })
      await page.keyboard.press('Escape')
    }
  })

  test('marks the whole line as no data when its terrain cannot be read', async ({ page }) => {
    await page.route(/profile\.worker/, (route) => route.abort())
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await page.locator('input[type=file]').setInputFiles(gpx())
    await expect(panel(page)).toContainText('The terrain could not be read')
    await expect(panel(page)).not.toContainText('Reading terrain data')
    await expect.poll(async () => (await marks(page)).map((m) => m.slope)).toEqual([null])
    await expect(panel(page).locator('.steep-key')).toContainText('No data')
  })

  test('shows no figure of the line before while it reads the new one', async ({ page }) => {
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (this: Worker, ...given: unknown[]) {
        const [message] = given as [{ trim?: unknown } | undefined]
        // The answer to a new trim never comes.
        if (document.documentElement.dataset.held && message?.trim) return
        Reflect.apply(post, this, given)
      } as typeof post
    })
    await mockSlopedDem(page)
    await open(page, gpx({ rows: [20, 180, 280, 380, 390] }))
    const terrain = panel(page).locator('.terrain-figures')
    await expect(terrain).toContainText('Whole line')
    const height = (await terrain.boundingBox())?.height
    await page.evaluate(() => {
      document.documentElement.dataset.held = 'yes'
    })
    await panel(page).getByRole('slider', { name: 'Trim end' }).fill('500')
    await expect(terrain.locator('dd')).toHaveText(['–', '–', '–', '–'])
    await expect(terrain).toContainText('Steepest: –')
    await expect.poll(async () => (await marks(page)).length).toBe(0)
    expect((await terrain.boundingBox())?.height).toBe(height)
  })

  test('says that the terrain it sums up could be steeper where it has no data', async ({
    page,
  }) => {
    await mockSlopedDem(page)
    await open(page)
    const terrain = panel(page).getByRole('region', { name: 'Terrain under the line' })
    await expect(terrain.locator('dd').first()).toHaveText(/^≥ \d/)
    await expect(terrain).toContainText(/Terrain data\d\d% of line/)
    await expect(terrain.getByRole('button')).toHaveText(/^Steepest: ≥ 4\d\.\d°/)
  })

  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [667, 375],
  ] as const) {
    test(`the terrain figures fit at ${width}x${height}, also in words`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'phones')
      await page.setViewportSize({ width, height })
      await mockSlopedDem(page, { bands: VALLEY })
      await open(page)
      const terrain = panel(page).locator('.terrain-figures')
      await expect(terrain.locator('dd').first()).toHaveText('No data for part')
      const over = await terrain.evaluate((el) => {
        const edge =
          el.closest('.track-panel__body, .view-sheet__body')?.getBoundingClientRect().right ?? 0
        return [...el.querySelectorAll('dd, dt, button, p')].filter((inner) => {
          const text = document.createRange()
          text.selectNodeContents(inner)
          return text.getBoundingClientRect().right > edge
        }).length
      })
      expect(over).toBe(0)
    })
  }

  test('takes the elevation from the file when it has one', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page, gpx({ elevations: true }))
    await expect(panel(page)).toContainText('Elevation from the file')
    expect(await metres(page, 'Highest')).toBe(2800)
    expect(await metres(page, 'Lowest')).toBe(2300)
    expect(await metres(page, 'Descent')).toBe(500)
  })

  test('is followed by mouse or finger and arrow keys, with a mark on the map', async ({
    page,
    isMobile,
  }) => {
    await mockSlopedDem(page)
    await open(page)
    await expect(mark(page)).toBeHidden()
    await chart(page).focus()
    await page.keyboard.press('Home')
    await expect(mark(page)).toBeVisible()
    await expect(chart(page)).toHaveAttribute('aria-valuetext', /0\.00 km.*\d+ m.*\d+\.\d°/)
    // Both slopes, each named.
    await expect(chart(page)).toHaveAttribute(
      'aria-valuetext',
      /terrain slope \d+\.\d°, line gradient \d+\.\d° down/,
    )
    await expect(panel(page).locator('.profile__readout')).toContainText(/Line \d+\.\d° down/)
    await expect(panel(page).locator('.profile__readout')).toContainText(/Terrain \d+\.\d°/)
    const start = await chart(page).getAttribute('aria-valuetext')
    await page.keyboard.press('ArrowRight')
    await expect(chart(page)).not.toHaveAttribute('aria-valuetext', start ?? '')
    await page.keyboard.press('End')
    await expect(chart(page)).toHaveAttribute('aria-valuetext', /terrain slope unknown/)

    const box = await chart(page).boundingBox()
    if (!box) throw new Error('no chart')
    const point = { x: box.x + box.width * 0.3, y: box.y + box.height / 2 }
    const before = await mark(page).getAttribute('data-lat')
    if (isMobile) await page.touchscreen.tap(point.x, point.y)
    else await page.mouse.move(point.x, point.y)
    await expect(mark(page)).not.toHaveAttribute('data-lat', before ?? '')
    // 30 % of 4.4 km.
    await expect(chart(page)).toHaveAttribute('aria-valuetext', /^1\.[23]\d km/)
    await expect(panel(page).locator('.profile__readout')).toContainText(/km/)
  })

  test('moves along the chart without a React render', async ({ page }) => {
    await page.addInitScript(() => {
      const hook = {
        commits: 0,
        supportsFiber: true,
        inject: () => 1,
        onCommitFiberRoot: () => hook.commits++,
        onCommitFiberUnmount: () => {},
        onPostCommitFiberRoot: () => {},
        checkDCE: () => {},
      }
      Object.assign(window, { __REACT_DEVTOOLS_GLOBAL_HOOK__: hook })
    })
    // What arrives on its own, as the crevasse warning does, renders once whenever it arrives.
    await withoutIce(page)
    await mockSlopedDem(page)
    await open(page)
    const commits = () =>
      page.evaluate(
        () =>
          (window as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: { commits: number } })
            .__REACT_DEVTOOLS_GLOBAL_HOOK__.commits,
      )
    await mapSettled(page)
    await chart(page).focus()
    const before = await commits()
    expect(before).toBeGreaterThan(0)
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight')
    const box = await chart(page).boundingBox()
    if (!box) throw new Error('no chart')
    await page.mouse.move(box.x + 5, box.y + 20)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width - 5, box.y + 20, { steps: 40 })
    await page.mouse.up()
    expect(await commits()).toBe(before)
  })

  // SC-001: the chart and the point card read the same degrees and elevation at the same place.
  test('agrees with the point card at 50 points (SC-001)', async ({ page, isMobile }) => {
    test.skip(isMobile, 'the reading does not depend on the screen')
    await mockSlopedDem(page)
    await open(page, gpx({ rows: [20, 180, 280, 380, 490] }))
    await chart(page).focus()
    await page.keyboard.press('Home')
    const count = Number(await chart(page).getAttribute('aria-valuemax')) + 1
    let checked = 0
    for (let i = 0; i < 50; i++) {
      await page.keyboard.press('Home')
      const column = Math.round((i * (count - 1)) / 49)
      for (let k = 0; k < Math.floor(column / 10); k++) await page.keyboard.press('PageUp')
      for (let k = 0; k < column % 10; k++) await page.keyboard.press('ArrowRight')
      const text = (await chart(page).getAttribute('aria-valuetext')) ?? ''
      const lng = Number(await mark(page).getAttribute('data-lng'))
      const lat = Number(await mark(page).getAttribute('data-lat'))
      await page.evaluate(
        ([lng, lat]) => {
          const map = window.__ubacMap
          if (!map) throw new Error('map is not exposed')
          const point = map.project([lng, lat])
          map.fire('click', { lngLat: { lng, lat }, point, originalEvent: new MouseEvent('click') })
        },
        [lng, lat] as const,
      )
      const status = page.locator('[data-readout-status]')
      const match = /elevation (\d+ m), terrain slope (\d+\.\d°)/.exec(text)
      if (!match) throw new Error(`no reading in "${text}"`)
      await expect(status).toHaveText(
        new RegExp(
          `^Elevation ${match[1]}\\. Slope ${match[2]?.replace('.', '\\.')}\\. Aspect [^.]+\\.$`,
        ),
      )
      checked++
    }
    expect(checked).toBe(50)
  })

  test('trims the start and the end, and undoes it', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page)
    const whole = await metres(page, 'Distance')
    const start = panel(page).getByRole('slider', { name: 'Trim start' })
    const end = panel(page).getByRole('slider', { name: 'Trim end' })
    const first = () =>
      page.evaluate(async () => {
        const source = window.__ubacMap?.getSource('ubac-track') as unknown as {
          getData: () => Promise<{ geometry: { coordinates: number[][][] } }>
        }
        return (await source.getData()).geometry.coordinates[0]?.[0]?.[1] ?? 0
      })
    const lat = await first()
    await start.fill('300')
    await expect.poll(() => metres(page, 'Distance')).toBeLessThan(whole - 250)
    await expect.poll(first).toBeLessThan(lat)
    await end.fill('1000')
    await expect.poll(() => metres(page, 'Distance')).toBeLessThan(whole - 1250)
    await panel(page).getByRole('button', { name: 'Undo trim' }).click()
    await expect.poll(() => metres(page, 'Distance')).toBe(whole)
    await expect.poll(first).toBe(lat)
  })

  test('trims with the mouse from both ends of one line, and back from where they meet', {
    tag: '@light-map',
  }, async ({ page }) => {
    await mockSlopedDem(page)
    await open(page)
    const start = panel(page).getByRole('slider', { name: 'Trim start' })
    const end = panel(page).getByRole('slider', { name: 'Trim end' })
    /** From one place of the line to another: 0 is its left end and 1 its right. */
    const drag = async (from: number, to: number) => {
      await start.scrollIntoViewIfNeeded()
      const line = await panel(page).locator('.trim__line').boundingBox()
      if (!line) throw new Error('no line')
      const x = (share: number) => line.x + 10 + share * (line.width - 20)
      await page.mouse.move(x(from), line.y + line.height / 2)
      await page.mouse.down()
      await page.mouse.move(x(to), line.y + line.height / 2, { steps: 2 })
      await page.mouse.up()
    }
    const value = async (slider: typeof start) => Number(await slider.inputValue())
    await drag(1, 0.5)
    expect(await value(start)).toBe(0)
    expect(await value(end)).toBeGreaterThan(0)
    await drag(0.5, 1)
    expect(await value(end)).toBe(0)
    // Together at either end, the handle that can still move is the one on top.
    await drag(0, 1)
    const far = await value(start)
    expect(far).toBeGreaterThan(0)
    await drag(1, 0)
    expect(await value(start)).toBeLessThan(far)
    await drag(1, 0)
    const back = await value(end)
    expect(back).toBeGreaterThan(0)
    await drag(0, 1)
    expect(await value(end)).toBeLessThan(back)
  })

  // A line across a steep face: gentle along it, steep under it.
  test('tells a gentle line from the steep ground it crosses', async ({ page }) => {
    await mockSlopedDem(page)
    const [a, b] = [at(375, 100), at(375, 400)]
    const line = gpx()
    line.buffer = Buffer.from(
      `<gpx><trk><trkseg>${[a, b]
        .map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`)
        .join('')}</trkseg></trk></gpx>`,
    )
    await open(page, line)
    await chart(page).focus()
    await page.keyboard.press('PageUp')
    await expect(chart(page)).toHaveAttribute(
      'aria-valuetext',
      /terrain slope 4[78]\.\d°, line gradient [0-2]\.\d°/,
    )
    await expect(panel(page).locator('path[data-slope="45"]')).toHaveAttribute('d', /M/)
  })

  // The file stops giving elevations: the terrain under the rest is still known, and steep.
  test('keeps the terrain slope where the line gradient is unknown', async ({ page }) => {
    await mockSlopedDem(page)
    const points = [20, 180, 280, 380, 490].map((row, i) => {
      const [lng, lat] = at(row)
      const ele = i < 2 ? `<ele>${2800 - i * 100}</ele>` : ''
      return `<trkpt lat="${lat}" lon="${lng}">${ele}</trkpt>`
    })
    const line = gpx()
    line.buffer = Buffer.from(`<gpx><trk><trkseg>${points.join('')}</trkseg></trk></gpx>`)
    await open(page, line)
    await expect(panel(page).locator('path[data-band="45"]')).toHaveAttribute('d', /M/)
    await expect(panel(page).locator('path[data-band="45"]')).toHaveCSS('fill', 'rgb(155, 63, 181)')
    await expect(panel(page)).toContainText(
      'No line gradient for part of the line: the strip at the top there is the terrain slope.',
    )
    await chart(page).focus()
    await page.keyboard.press('End')
    await expect(chart(page)).toHaveAttribute(
      'aria-valuetext',
      /terrain slope \d+\.\d°, line gradient unknown/,
    )
  })

  test('says where each slope comes from behind the "i", the warning out of what scrolls', {
    tag: '@light-map',
  }, async ({ page }) => {
    await mockSlopedDem(page)
    await open(page, gpx({ elevations: true }))
    const source = panel(page).getByText('Line gradient from the file’s elevations.')
    // The sheet of a phone has them under the charts.
    if (!inSheet(page)) {
      await expect(source).toBeHidden()
      await panel(page).getByRole('button', { name: 'Chart details' }).click()
    }
    await expect(source).toBeVisible()
    await expect(source).toContainText('Terrain slope estimated from Mapterhorn elevation data.')
    await page.keyboard.press('Escape')
    const warning = panel(page).getByText('Slope is not avalanche danger.')
    await expect(warning).toBeInViewport({ ratio: 1 })
    const scrolls = panel(page).locator(':is(.track-panel__body, .view-sheet__body)')
    await expect(scrolls.filter({ has: warning })).toHaveCount(0)
  })

  test('always keeps a piece of the line, and the size of the panel while trimming', {
    tag: '@light-map',
  }, async ({ page }) => {
    await mockSlopedDem(page)
    await open(page)
    const start = panel(page).getByRole('slider', { name: 'Trim start' })
    await start.scrollIntoViewIfNeeded()
    const size = () =>
      panel(page).evaluate((e) =>
        [e, e.querySelector('.steep-key')].flatMap((box) => [box?.clientWidth, box?.clientHeight]),
      )
    const before = await size()
    const box = await start.boundingBox()
    if (!box) throw new Error('no control')
    await page.mouse.move(box.x + 8, box.y + box.height / 2)
    await page.mouse.down()
    for (const share of [0.3, 0.7, 1]) {
      await page.mouse.move(box.x + box.width * share, box.y + box.height / 2, { steps: 5 })
      expect(await size()).toEqual(before)
    }
    await expect.poll(() => metres(page, 'Distance')).toBeLessThan(100)
    expect(await metres(page, 'Distance')).toBeGreaterThanOrEqual(45)
    await expect(chart(page)).toBeVisible()
    expect(await size()).toEqual(before)
    await page.mouse.up()
  })

  test('says a steep stretch may be steeper where part has no data, and keeps its width', async ({
    page,
  }) => {
    await mockSlopedDem(page)
    // East along the 48° band and out of the tile, where there is no data, in the middle of a column.
    const points = [256, 681].map((column) => at(375, column))
    const line = gpx()
    line.buffer = Buffer.from(
      `<gpx version="1.1" creator="test"><trk><trkseg>${points
        .map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`)
        .join('')}</trkseg></trk></gpx>`,
    )
    await open(page, line)
    await chart(page).focus()
    await page.keyboard.press('Home')
    for (let i = 0; i < 14; i++) await page.keyboard.press('PageUp')
    const text = async () => (await chart(page).getAttribute('aria-valuetext')) ?? ''
    for (let i = 0; i < 9 && !(await text()).includes('no data for part'); i++) {
      await page.keyboard.press('ArrowRight')
    }
    expect(await text()).toMatch(/terrain slope 4\d\.\d°, no data for part/)
    await expect(panel(page).locator('.profile__readout')).toContainText(/≥ 4\d\.\d°/)
    const width = await panel(page)
      .locator(':is(.track-panel__body, .view-sheet__body)')
      .evaluate((body) => [body.scrollWidth, body.clientWidth] as const)
    expect(width[0]).toBeLessThanOrEqual(width[1])
  })

  test('says when part of the terrain comes from coarser data', async ({ page }) => {
    await mockSlopedDem(page, { coarse: true })
    await open(page)
    await expect(panel(page)).toContainText('Coarser elevation data in part')
    await expect(panel(page)).not.toContainText('could not be loaded')
  })

  test('says when terrain could not be read, and reads it again', async ({ page }) => {
    const dem = await mockSlopedDem(page, { down: true })
    await open(page)
    await expect(panel(page)).toContainText('Some terrain data could not be loaded.')
    await expect(panel(page).locator('path[data-slope="30"]')).not.toHaveAttribute('d', /M/)
    dem.restore()
    await panel(page).getByRole('button', { name: 'Try again' }).click()
    await expect(panel(page).locator('path[data-slope="30"]')).toHaveAttribute('d', /M/)
  })

  test('needs a second point for a chart', { tag: '@light-map' }, async ({ page }) => {
    await mockSlopedDem(page)
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    await page.locator('input[type=file]').setInputFiles(gpx({ rows: [200, 200] }))
    await expect(panel(page)).toBeVisible()
    await showCharts(page)
    await expect(panel(page)).toContainText('A chart needs two points apart.')
    await expect(chart(page)).toBeHidden()
  })

  test('works by keyboard and axe finds nothing', { tag: '@light-map' }, async ({ page }) => {
    await mockSlopedDem(page)
    await open(page)
    await chart(page).focus()
    await page.keyboard.press('ArrowRight')
    const { violations } = await new AxeBuilder({ page })
      .exclude('.maplibregl-map')
      .exclude('.compass')
      .analyze()
    expect(violations).toEqual([])
  })

  for (const { width, height } of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 750, height: 342 },
    { width: 667, height: 375 },
    { width: 568, height: 320 },
  ]) {
    test(`covers no control at ${width}x${height}, open or folded`, {
      tag: ['@light-map', sizeTag(width < 1440)],
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await mockSlopedDem(page)
      await open(page)
      await lowerSheet(page)
      // At 568x320 the slope legend reaches the top row with or without a line open.
      const views = (['Relief', 'Slope', 'Elevation'] as const).filter(
        (view) => height > 320 || view !== 'Slope',
      )
      for (const view of views) {
        await pickView(page, view)
        await showTab(page, 'line')
        for (const expanded of inSheet(page) ? [''] : ['true', 'false']) {
          if (expanded && (await toggle(page).getAttribute('aria-expanded')) !== expanded) {
            await toggle(page).click()
          }
          const controls = [
            '.view-picker__button',
            '.open-track',
            width > 720 ? '.search__field' : '.search__open',
            '.compass',
            // Held sideways it leaves its room to the line's panel.
            ...(height > 500 ? switcher(width) : []),
            '.maplibregl-ctrl-attrib',
            LEGEND,
            ...(inSheet(page) ? [] : ['.track-panel']),
          ]
          // A change of view writes the credit again.
          await expect(page.locator('.maplibregl-ctrl-attrib')).toBeVisible()
          await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden()
          // The credit follows the panel's height within the same frame: a box read in between is
          // not what is painted.
          await expect(async () => {
            const boxes = await Promise.all(
              controls.map(async (selector) => {
                const found = await page.locator(selector).boundingBox()
                if (!found) throw new Error(`${selector} is not on screen`)
                return { selector, ...found }
              }),
            )
            for (const [i, a] of boxes.entries()) {
              for (const b of boxes.slice(i + 1)) {
                const covered =
                  a.x < b.x + b.width &&
                  b.x < a.x + a.width &&
                  a.y < b.y + b.height &&
                  b.y < a.y + a.height
                expect(covered, `${view}, open ${expanded}: ${JSON.stringify([a, b])}`).toBe(false)
              }
            }
            const mine = boxes.at(-1)
            expect((mine?.y ?? 0) + (mine?.height ?? 0)).toBeLessThanOrEqual(height)
          }).toPass({ timeout: 15_000 })
          // On the lowest screens all of the panel scrolls, and starts with the warnings.
          await panel(page).evaluate((element) => element.scrollTo(0, 0))
          await expect(panel(page).getByText(AVALANCHE)).toBeInViewport({ ratio: 1 })
          await expect(panel(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
        }
        // The open charts can be reached, each one whole.
        if (!inSheet(page)) await toggle(page).click()
        else if (view === views.at(-1)) await showCharts(page)
        else continue
        await chart(page).scrollIntoViewIfNeeded()
        await expect(chart(page)).toBeInViewport()
      }
    })
  }

  test('panel matches the visual baseline', async ({ page }) => {
    await mockSlopedDem(page)
    await open(page)
    await chart(page).focus()
    await page.keyboard.press('Home')
    for (let i = 0; i < 12; i++) await page.keyboard.press('PageUp')
    // The shot is of the panel: a runner without a GPU still drawing terrain cannot take it in time.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const map = window.__ubacMap
          if (!map) throw new Error('map is not exposed')
          map.setTerrain(null)
          for (const { id } of map.getStyle().layers)
            map.setLayoutProperty(id, 'visibility', 'none')
          map.once('idle', () => resolve())
          map.triggerRepaint()
        }),
    )
    await expect(panel(page)).toHaveScreenshot('profile-panel.png', { stylePath: screenshotCss })
  })
})
