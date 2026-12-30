import { readFileSync } from 'node:fs'
import { lineLength } from '../../../packages/map-engine/src/track/line'
import { parseGpx } from '../../../packages/map-engine/src/track/parse-gpx'
import type { TrackLines } from '../../../packages/map-engine/src/track/track-layer'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Locator, type Page, test } from './test'

test.use({ map: 'light' })

// Card #134: the open line, taken away as a GPX. Every line here is invented.

const SKETCH = 'A sketch, not checked on the ground.'
const [LNG, LAT] = at(250)
const VIEW = `/#14/${LAT.toFixed(5)}/${LNG.toFixed(5)}`

const exportButton = (panel: Locator) =>
  panel.getByRole('button', { name: 'Export GPX', exact: true })
const distance = (panel: Locator) =>
  panel.locator('.profile__figure', { hasText: 'Distance' }).locator('dd')

async function ready(page: Page, url = VIEW) {
  await page.goto(url)
  await page.locator('[data-map-ready]').waitFor()
}

/** Three points by the keyboard's way: the centre of the map, which moves in between. */
async function drawLine(page: Page) {
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  const panel = page.getByRole('region', { name: 'Drawn line' })
  const add = panel.getByRole('button', { name: 'Add centre' })
  const canvas = page.locator('canvas.maplibregl-canvas')
  const settled = () => page.waitForFunction(() => !window.__ubacMap?.isMoving())
  await add.click()
  for (const [i, key] of ['ArrowRight', 'ArrowDown'].entries()) {
    await canvas.press(key)
    await settled()
    await add.click()
    await expect(page.locator('.draw-point')).toHaveCount(i + 2)
  }
  return panel
}

/** A GPX straight down the invented tile, with what another app would add to it. */
const FILE = {
  name: 'zzqfilename.gpx',
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from(
    '<gpx version="1.1" creator="ZZQDEVICE"><metadata><author><name>ZZQAUTHOR</name></author>' +
      '<time>2031-07-13T07:11:13Z</time></metadata><trk><name>Saturday couloir</name><trkseg>' +
      [100, 200, 300, 400]
        .map((row, i) => {
          const [lng, lat] = at(row)
          return `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><ele>${2800 - i * 100}</ele><time>2031-07-13T07:11:13Z</time></trkpt>`
        })
        .join('') +
      '</trkseg></trk></gpx>',
  ),
}

async function openFile(page: Page) {
  await ready(page)
  await page.locator('input[type=file]').setInputFiles(FILE)
  return page.getByRole('region', { name: 'Open track' })
}

async function download(page: Page, panel: Locator) {
  await expect(exportButton(panel)).toBeEnabled()
  const wait = page.waitForEvent('download')
  await exportButton(panel).click()
  const file = await wait
  const text = readFileSync(await file.path(), 'utf8')
  const track = parseGpx(text)
  const lines: TrackLines = track.segments.map((s) => s.map((p) => [p.lng, p.lat]))
  return { name: file.suggestedFilename(), text, track, metres: lineLength(lines) }
}

/** The panel's distance, in metres, and how far off it may be for what it rounds. */
async function shown(panel: Locator) {
  const text = await distance(panel).innerText()
  const value = Number.parseFloat(text)
  return text.includes('km') ? { metres: value * 1000, off: 10 } : { metres: value, off: 2 }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
  await mockSlopedDem(page)
})

test('a drawn line, once finished, is downloaded as the curve that is seen', async ({ page }) => {
  await ready(page)
  const panel = await drawLine(page)
  // Not while it is still being drawn.
  await expect(exportButton(panel)).toHaveCount(0)
  await panel.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(distance(panel)).toHaveText(/\d/)
  const file = await download(page, panel)
  expect(file.name).toBe('ubac-line.gpx')
  expect(file.text).toContain('creator="Ubac"')
  expect(file.text).toContain(`<desc>${SKETCH}</desc>`)
  expect(file.text).not.toContain('<time>')
  expect(file.track.name).toBe('Drawn line')
  expect(file.track.segments).toHaveLength(1)
  const points = file.track.segments[0] ?? []
  expect(points.length).toBeGreaterThan(3)
  for (const point of points) expect(point.ele).toBeGreaterThan(0)
  const panelSays = await shown(panel)
  expect(Math.abs(file.metres - panelSays.metres)).toBeLessThanOrEqual(panelSays.off)
})

test('a trimmed file is downloaded trimmed, with nothing personal of the file', async ({
  page,
  browserName,
}) => {
  const panel = await openFile(page)
  const toggle = panel.getByRole('button', { name: 'Charts and trim' })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  const trim = panel.getByRole('slider', { name: 'Trim start' })
  await expect(distance(panel)).toHaveText(/\d/)
  const whole = await shown(panel)
  await trim.focus()
  await trim.press('PageUp')
  await expect.poll(async () => (await shown(panel)).metres).toBeLessThan(whole.metres)
  const file = await download(page, panel)
  // Playwright's WebKit writes the space of a name as a low line.
  const space = browserName === 'webkit' ? '_' : ' '
  expect(file.name).toBe(`Saturday${space}couloir.gpx`)
  expect(file.track.name).toBe('Saturday couloir')
  for (const secret of ['ZZQ', 'zzq', '2031', '<time', '<author', '<desc']) {
    expect(file.text).not.toContain(secret)
  }
  const panelSays = await shown(panel)
  expect(Math.abs(file.metres - panelSays.metres)).toBeLessThanOrEqual(panelSays.off)
  // The first point is past the one cut off, and its elevation is between the file's.
  const first = file.track.segments[0]?.[0]
  expect(first?.lat).toBeLessThan(at(100)[1])
  expect(first?.ele).toBeLessThan(2800)
  expect(first?.ele).toBeGreaterThan(2700)
})

test('writes no elevation where the terrain could not be read, and says so', async ({ page }) => {
  await mockSlopedDem(page, { down: true })
  await ready(page)
  const panel = await drawLine(page)
  await panel.getByRole('button', { name: 'Done', exact: true }).click()
  const file = await download(page, panel)
  await expect(
    panel.getByText('Some terrain data could not be loaded: the GPX has no elevation there.'),
  ).toBeVisible()
  const points = file.track.segments[0] ?? []
  expect(points.length).toBeGreaterThan(3)
  for (const point of points) expect(point.ele).toBeUndefined()
  expect(file.text).not.toContain('<ele>')
})

test('exports with no terrain to be had when the profile worker fails', async ({
  page,
  context,
}) => {
  await context.route('**/assets/profile.worker-*', (route) => route.abort())
  const opened = await openFile(page)
  const file = await download(page, opened)
  expect(file.track.segments[0]?.map((p) => p.ele)).toEqual([2800, 2700, 2600, 2500])
  await opened.getByRole('button', { name: 'Remove line' }).click()
  const drawn = await drawLine(page)
  await drawn.getByRole('button', { name: 'Done', exact: true }).click()
  const line = await download(page, drawn)
  await expect(
    drawn.getByText('The terrain data could not be read: the GPX has no elevation.'),
  ).toBeVisible()
  expect(line.text).not.toContain('<ele>')
})

test('exports an opened file at once, without waiting for the terrain', async ({
  page,
  context,
}) => {
  // The terrain under the line never arrives.
  await context.route('https://download.mapterhorn.com/6-32-23.pmtiles', () => {})
  const panel = await openFile(page)
  const file = await download(page, panel)
  await expect(panel).toContainText('Reading terrain data')
  expect(file.track.segments[0]).toHaveLength(4)
})

test('asks the network for nothing when it exports an opened file', async ({ page, context }) => {
  const panel = await openFile(page)
  // Once the figures are in and the map has its tiles, nothing else is on its way.
  await expect(distance(panel)).toHaveText(/\d/)
  await page.waitForFunction(
    () => window.__ubacMap?.areTilesLoaded() && !window.__ubacMap.isMoving(),
  )
  const sent: string[] = []
  context.on('request', (request) => {
    if (request.url().startsWith('http')) sent.push(request.url())
  })
  await download(page, panel)
  expect(sent).toEqual([])
})

test('says when the file cannot be made', async ({ page }) => {
  const panel = await openFile(page)
  await expect(exportButton(panel)).toBeEnabled()
  await page.evaluate(() => {
    URL.createObjectURL = () => {
      throw new Error('no room')
    }
  })
  await exportButton(panel).click()
  await expect(panel.getByText('The GPX could not be saved.')).toBeVisible()
})

test('is beside the close button at every size, without scrolling', async ({ page, isMobile }) => {
  test.skip(isMobile, 'it sets its own sizes')
  const panel = await openFile(page)
  await expect(exportButton(panel)).toBeEnabled()
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [667, 375],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height })
    const size = `${width}x${height}`
    await expect(exportButton(panel), size).toBeInViewport({ ratio: 1 })
    const button = await exportButton(panel).boundingBox()
    const close = await panel.getByRole('button', { name: 'Remove line' }).boundingBox()
    if (!button || !close) throw new Error('element has no box')
    expect(Math.min(button.width, button.height), size).toBeGreaterThanOrEqual(48)
    expect(button.y, size).toBeCloseTo(close.y, 0)
    expect(button.x + button.width, size).toBeLessThanOrEqual(close.x)
  }
})
