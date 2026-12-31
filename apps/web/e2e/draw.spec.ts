import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { mockAerial } from './aerial-mock'
import { card, HASH, legend, mockBulletin, tapRegion } from './bulletin-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem, VALLEY } from './sloped-dem'
import { expect, type Locator, type Page, sizeTag, test } from './test'

test.use({ map: 'light' })

// Spec 008 US1: draw a line by hand and measure it. Every line here is invented, over an invented
// relief.

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))
const AVALANCHE = 'Terrain above and beside the line can avalanche too.'
const SKETCH = 'A sketch, not checked on the ground.'
const GPX_NOTE = 'A recorded track says where someone went'
const FORBIDDEN =
  /\bsafe|segur|sense risc|risk.free|recommend|\beasy\b|good conditions|max(imum)? slope/i

const [LNG, LAT] = at(250)
/** Over the middle of the invented relief, looking straight down. */
const VIEW = `/#14/${LAT.toFixed(5)}/${LNG.toFixed(5)}`

const panel = (page: Page) => page.getByRole('region', { name: 'Drawn line' })
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true })
const draw = (page: Page) => page.getByRole('button', { name: 'Draw', exact: true })
const handles = (page: Page) => page.locator('.draw-point')
const chart = (page: Page) => panel(page).getByRole('slider', { name: 'Line profile' })
const figure = (page: Page, name: string) =>
  panel(page).locator('.profile__figure', { hasText: name }).locator('dd')
const readout = (page: Page) => page.getByRole('region', { name: 'Point readout' })

async function ready(page: Page, url = VIEW) {
  await page.goto(url)
  await page.locator('[data-map-ready]').waitFor()
}

async function start(page: Page, url = VIEW) {
  await ready(page, url)
  await draw(page).click()
  await expect(panel(page)).toBeVisible()
  await terrainLoaded(page)
}

/** A tap on terrain still loading lands somewhere else once it is there. */
const terrainLoaded = (page: Page) =>
  page.waitForFunction(() => window.__ubacMap?.areTilesLoaded() && !window.__ubacMap.isMoving())

/** Places on the map clear of the panel and the legend, zigzagging left to right. */
function spots(page: Page, count: number) {
  const { width } = page.viewportSize() ?? { width: 0 }
  const [left, top, across, down] = width > 720 ? [420, 280, 480, 260] : [50, 420, width - 110, 50]
  return Array.from({ length: count }, (_, i) => ({
    x: left + (across * i) / Math.max(1, count - 1),
    y: top + (i % 2) * down,
  }))
}

async function tap(page: Page, isMobile: boolean, { x, y }: { x: number; y: number }) {
  if (isMobile) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
}

/** Adds points where `spots` says, one at a time. `lower`: that many pixels further down. */
async function addPoints(page: Page, isMobile: boolean, count: number, lower = 0) {
  const have = await handles(page).count()
  for (const [i, spot] of spots(page, count).entries()) {
    if (i < have) continue
    await tap(page, isMobile, { x: spot.x, y: spot.y + lower })
    await expect(handles(page)).toHaveCount(i + 1)
  }
}

/** Drags from one place to another, with the mouse or with a finger: `@chromium-phone`. */
async function drag(
  page: Page,
  isMobile: boolean,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  if (!isMobile) {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move(to.x, to.y, { steps: 20 })
    await page.mouse.up()
    return
  }
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] })
  await touch('touchStart', from)
  for (let i = 1; i <= 20; i++) {
    await touch('touchMove', {
      x: from.x + ((to.x - from.x) * i) / 20,
      y: from.y + ((to.y - from.y) * i) / 20,
    })
  }
  await touch('touchEnd')
  await cdp.detach()
}

async function middle(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('element has no box')
  return { ...box, x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

/** The points of the line on the map. */
const onMap = (page: Page) =>
  page.evaluate(async () => {
    const source = window.__ubacMap?.getSource('ubac-track') as unknown as
      | { getData: () => Promise<{ geometry: { coordinates: [number, number][][] } }> }
      | undefined
    return source ? ((await source.getData()).geometry.coordinates[0] ?? []) : []
  })

const camera = (page: Page) =>
  page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    const { lng, lat } = map.getCenter()
    return [lng, lat, map.getZoom(), map.getBearing(), map.getPitch()]
  })

/** The points of the line, where their handles are. */
const points = (page: Page) =>
  handles(page).evaluateAll((all) =>
    all.map((e) => [
      Number((e as HTMLElement).dataset.lng),
      Number((e as HTMLElement).dataset.lat),
    ]),
  )

/** Charts start folded on a phone. */
async function showCharts(page: Page) {
  await unfoldCharts(page)
  await expect(chart(page)).toBeVisible()
}

async function unfoldCharts(page: Page) {
  const toggle = button(page, 'Charts')
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
}

const metres = async (page: Page) => {
  const text = await figure(page, 'Distance').innerText()
  return Number.parseFloat(text) * (text.includes('km') ? 1000 : 1)
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
  await mockSlopedDem(page)
})

test.describe('draw a line', () => {
  test('adds a point for each tap, without moving the camera', async ({ page, isMobile }) => {
    await start(page)
    await expect(draw(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(panel(page)).toContainText('Tap the map to add points.')
    await expect(panel(page).getByText(AVALANCHE)).toBeVisible()
    await expect(panel(page).getByText(SKETCH)).toBeVisible()
    await expect(panel(page)).not.toContainText(GPX_NOTE)
    const before = await camera(page)
    await addPoints(page, isMobile, 1)
    await expect(panel(page)).toContainText('Add another point to measure the line.')
    await expect(chart(page)).toBeHidden()
    await expect(figure(page, 'Distance')).toBeHidden()
    await addPoints(page, isMobile, 5)
    // A curve through the points, not the straight lines between them.
    await expect.poll(async () => (await onMap(page)).length).toBeGreaterThan(5)
    const line = await onMap(page)
    for (const point of await points(page)) expect(line).toContainEqual(point)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(500)
    await expect(panel(page)).toContainText('Elevation from the terrain data')
    await expect(panel(page)).toContainText('Height: line gradient.')
    await expect(panel(page).getByRole('slider', { name: 'Trim start' })).toHaveCount(0)
    expect(await camera(page)).toEqual(before)
    await expect(readout(page)).toHaveCount(0)
    await expect(panel(page)).not.toContainText(FORBIDDEN)
  })

  test('moving the map adds no point', { tag: '@chromium-phone' }, async ({ page, isMobile }) => {
    await start(page)
    const before = await camera(page)
    const [from, to] = spots(page, 2)
    if (!from || !to) throw new Error('no spots')
    await drag(page, isMobile, from, to)
    await expect.poll(() => camera(page)).not.toEqual(before)
    await expect(handles(page)).toHaveCount(0)
  })

  test('a point is dragged, with a 48 px target', { tag: '@chromium-phone' }, async ({
    page,
    isMobile,
  }) => {
    await start(page)
    // On a phone, under the panel with its charts.
    await addPoints(page, isMobile, 3, isMobile ? 140 : 0)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    const whole = await metres(page)
    const line = await onMap(page)
    const placed = await points(page)
    const before = await camera(page)
    const handle = await middle(handles(page).nth(2))
    expect(Math.min(handle.width, handle.height)).toBeGreaterThanOrEqual(48)
    const view = page.viewportSize() ?? { width: 0, height: 0 }
    // Away from the other two, and clear of the panel.
    const to = { x: Math.min(view.width - 30, handle.x + 120), y: handle.y + 40 }
    await drag(page, isMobile, handle, to)
    await expect.poll(async () => (await points(page))[2]).not.toEqual(placed[2])
    expect((await points(page)).slice(0, 2)).toEqual(placed.slice(0, 2))
    expect(await onMap(page)).toContainEqual((await points(page))[2])
    await expect(handles(page)).toHaveCount(3)
    await expect.poll(() => metres(page)).not.toBe(whole)
    expect(await camera(page)).toEqual(before)
    // One undo takes the whole drag back.
    await button(page, 'Undo').click()
    await expect.poll(() => onMap(page)).toEqual(line)
    await expect.poll(() => metres(page)).toBe(whole)
  })

  test('a drag let go over the panel ends there', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a finger keeps its drag wherever it lifts')
    await start(page)
    await addPoints(page, isMobile, 2)
    const handle = await middle(handles(page).nth(1))
    const over = await middle(panel(page))
    await drag(page, isMobile, handle, over)
    const line = await onMap(page)
    await page.mouse.move(handle.x, handle.y, { steps: 5 })
    expect(await onMap(page)).toEqual(line)
    await button(page, 'Undo').click()
    await expect.poll(async () => (await onMap(page))[1]).not.toEqual(line[1])
    await expect(handles(page)).toHaveCount(2)
  })

  test('undoes, clears, takes the clear back and leaves', async ({ page, isMobile }) => {
    await start(page)
    await expect(button(page, 'Undo')).toBeDisabled()
    await expect(button(page, 'Clear')).toBeDisabled()
    await addPoints(page, isMobile, 3)
    await button(page, 'Undo').click()
    await expect(handles(page)).toHaveCount(2)
    await button(page, 'Clear').click()
    await expect(handles(page)).toHaveCount(0)
    await expect.poll(() => onMap(page)).toEqual([])
    await button(page, 'Undo').click()
    await expect(handles(page)).toHaveCount(2)
    await button(page, 'Done').click()
    await expect(draw(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(handles(page)).toHaveCount(0)
    // The line and its figures stay, and a tap reads a point again.
    await expect(panel(page)).toBeVisible()
    await expect(button(page, 'Undo')).toHaveCount(0)
    expect(await onMap(page)).toHaveLength(2)
    const [spot] = spots(page, 1)
    if (!spot) throw new Error('no spot')
    await tap(page, isMobile, { x: spot.x + 30, y: spot.y + 30 })
    await expect(readout(page)).toBeVisible()
    // Back into the mode: the readout goes, and the points are there to move.
    await draw(page).click()
    await expect(readout(page)).toHaveCount(0)
    await expect(handles(page)).toHaveCount(2)
    // A phone drops the panel's title while drawing, and the X with it.
    if (isMobile) await button(page, 'Done').click()
    await panel(page).getByRole('button', { name: 'Remove line' }).click()
    await expect(panel(page)).toBeHidden()
    await expect(draw(page)).toBeFocused()
    await expect(draw(page)).toHaveAttribute('aria-pressed', 'false')
    expect(await onMap(page)).toEqual([])
  })

  test('leaves no line behind when there is only a point', async ({ page, isMobile }) => {
    await start(page)
    await addPoints(page, isMobile, 1)
    await draw(page).click()
    await expect(panel(page)).toBeHidden()
    await expect(handles(page)).toHaveCount(0)
  })

  test('adds the centre of the map by keyboard, and axe finds nothing', async ({ page }) => {
    await ready(page)
    await draw(page).focus()
    await page.keyboard.press('Enter')
    await expect(panel(page)).toBeVisible()
    const add = button(page, 'Add centre')
    await add.focus()
    await page.keyboard.press('Enter')
    await expect(handles(page)).toHaveCount(1)
    await expect(add).toBeFocused()
    const canvas = page.locator('canvas.maplibregl-canvas')
    await canvas.press('ArrowRight')
    await add.press('Enter')
    await expect(handles(page)).toHaveCount(2)
    const [first, second] = await onMap(page)
    expect(first?.[0]).toBeCloseTo(LNG, 4)
    expect(second?.[0]).toBeGreaterThan(first?.[0] ?? 0)
    await showCharts(page)
    const scan = () =>
      new AxeBuilder({ page }).exclude('.maplibregl-map').exclude('.compass').analyze()
    expect((await scan()).violations).toEqual([])
    await button(page, 'Done').press('Enter')
    expect((await scan()).violations).toEqual([])
  })

  test('keeps the line in the page: nothing sent, stored or logged', async ({
    page,
    context,
    isMobile,
    browserName,
  }) => {
    const sent: string[] = []
    context.on('request', (request) => {
      sent.push(`${request.url()} ${request.postData() ?? ''}`)
    })
    // Firefox puts the page's address, which has the middle of the map, in its own warnings.
    const own = (text: string) =>
      browserName === 'firefox' ? text.replaceAll(page.url(), '') : text
    page.on('console', (message) => sent.push(own(message.text())))
    await start(page)
    const url = page.url()
    await addPoints(page, isMobile, 3)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    const points = await onMap(page)
    await button(page, 'Done').click()
    const kept = await page.evaluate(async () => ({
      storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }))
    expect(kept).toEqual({ storage: '[{"ubac:view":"relief"},{},""]', databases: 0, caches: 0 })
    expect(page.url()).toBe(url)
    for (const value of points.flat()) {
      for (const line of sent) expect(line).not.toContain(value.toFixed(4))
    }
    await page.reload()
    await page.locator('[data-map-ready]').waitFor()
    await expect(panel(page)).toHaveCount(0)
  })

  test('asks before it takes away an open GPX', async ({ page }) => {
    const [a, b] = [at(200), at(300)]
    await ready(page)
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(
        `<gpx version="1.1" creator="test"><trk><trkseg>${[a, b]
          .map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`)
          .join('')}</trkseg></trk></gpx>`,
      ),
    })
    const gpx = page.getByRole('region', { name: 'Open track' })
    await expect(gpx).toBeVisible()
    const ask = page.getByRole('alertdialog', { name: 'Replace the open GPX' })
    await draw(page).click()
    await expect(ask).toHaveAccessibleDescription('Drawing removes the open GPX.')
    await expect(ask).toContainText('Drawing removes the open GPX.')
    await ask.getByRole('button', { name: 'Keep GPX' }).click()
    await expect(ask).toHaveCount(0)
    await expect(gpx).toBeVisible()
    await expect(draw(page)).toBeFocused()
    // A question left open when the GPX goes is not asked again for the next one.
    await draw(page).click()
    await gpx.getByRole('button', { name: 'Remove line' }).click()
    await expect(ask).toHaveCount(0)
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(
        `<gpx><trk><trkseg>${[a, b]
          .map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`)
          .join('')}</trkseg></trk></gpx>`,
      ),
    })
    await expect(gpx).toBeVisible()
    await expect(ask).toHaveCount(0)
    await draw(page).click()
    await ask.getByRole('button', { name: 'Remove and draw' }).click()
    await expect(gpx).toHaveCount(0)
    await expect(panel(page)).toContainText('Tap the map to add points.')
    expect(await onMap(page)).toEqual([])
  })

  test('asks before a GPX takes away a drawn line', async ({ page, isMobile }) => {
    await start(page)
    await addPoints(page, isMobile, 3)
    const line = await onMap(page)
    const choose = () =>
      page.locator('input[type=file]').setInputFiles({
        name: 'line.gpx',
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(
          `<gpx><trk><trkseg>${[at(200), at(300)]
            .map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`)
            .join('')}</trkseg></trk></gpx>`,
        ),
      })
    const ask = page.getByRole('alertdialog', { name: 'Replace the drawn line' })
    const gpx = page.getByRole('region', { name: 'Open track' })
    await choose()
    await expect(ask).toHaveAccessibleDescription('Opening a GPX removes the drawn line.')
    await expect(ask).toContainText('Opening a GPX removes the drawn line.')
    await ask.getByRole('button', { name: 'Keep line' }).click()
    await expect(ask).toHaveCount(0)
    await expect(gpx).toHaveCount(0)
    expect(await onMap(page)).toEqual(line)
    await choose()
    await ask.getByRole('button', { name: 'Remove and open' }).click()
    await expect(gpx).toBeVisible()
    await expect(panel(page)).toHaveCount(0)
    await expect(draw(page)).toHaveAttribute('aria-pressed', 'false')
  })

  /** The point is corrected once all the relief is drawn, which takes CI, without a GPU, long. */
  async function reliefLoads(page: Page, isMobile: boolean) {
    if (!isMobile) await page.setViewportSize({ width: 1024, height: 700 })
  }

  // The tap lands on a flat map; the relief that arrives moves the ground under it.
  test('corrects a point tapped while the terrain loads', { tag: '@real-map' }, async ({
    page,
    isMobile,
  }) => {
    await reliefLoads(page, isMobile)
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('https://download.mapterhorn.com/**', async (route) => {
      await held
      await route.fallback()
    })
    // Tilted, so that the height of the ground moves it on screen.
    await ready(page, `${VIEW}/0/45`)
    await draw(page).click()
    await expect(panel(page)).toBeVisible()
    const [spot] = spots(page, 1)
    if (!spot) throw new Error('no spot')
    await tap(page, isMobile, spot)
    await expect(handles(page)).toHaveCount(1)
    // The point as it is now: the correction writes it anew.
    const off = async () => {
      const [placed] = await points(page)
      return page.evaluate(
        ([point, spot]) => {
          const map = window.__ubacMap
          if (!map || !point) return Infinity
          const at = map.project(point as [number, number])
          const box = map.getContainer().getBoundingClientRect()
          return Math.hypot(at.x + box.x - spot.x, at.y + box.y - spot.y)
        },
        [placed, spot] as const,
      )
    }
    // Before the relief is there, the tap reads where it was made.
    expect(await off()).toBeLessThan(4)
    const [flat] = await points(page)
    release()
    await expect.poll(async () => (await points(page))[0], { timeout: 60_000 }).not.toEqual(flat)
    await terrainLoaded(page)
    await expect.poll(off).toBeLessThan(4)
  })

  // The same pixel is somewhere else once the camera gets there.
  test('leaves a point tapped while the map moves where it was tapped', {
    tag: '@real-map',
  }, async ({ page }) => {
    await start(page)
    const tapped = await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      const { lng, lat } = map.getCenter()
      map.easeTo({ center: [lng + 0.01, lat], duration: 1500, essential: true })
      return new Promise<[number, number]>((resolve) => {
        map.once('move', () => {
          const at = map.getCenter()
          map.fire('click', {
            lngLat: at,
            point: map.project(at),
            originalEvent: new MouseEvent('click'),
          })
          resolve([at.lng, at.lat])
        })
      })
    })
    await expect(handles(page)).toHaveCount(1)
    await terrainLoaded(page)
    await page.waitForTimeout(500)
    expect((await points(page))[0]).toEqual(tapped)
  })

  test('dragging one point keeps the correction of another', {
    tag: ['@real-map', '@chromium-phone'],
  }, async ({ page, isMobile }) => {
    await reliefLoads(page, isMobile)
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('https://download.mapterhorn.com/**', async (route) => {
      await held
      await route.fallback()
    })
    await ready(page, `${VIEW}/0/45`)
    await draw(page).click()
    await expect(panel(page)).toBeVisible()
    for (const [i, spot] of spots(page, 2).entries()) {
      await tap(page, isMobile, spot)
      await expect(handles(page)).toHaveCount(i + 1)
    }
    const handle = await middle(handles(page).nth(1))
    await drag(page, isMobile, handle, { x: handle.x - 40, y: handle.y - 30 })
    const [flat] = await points(page)
    release()
    await expect.poll(async () => (await points(page))[0], { timeout: 60_000 }).not.toEqual(flat)
  })

  // Spec 008: on a phone held upright both charts are read without scrolling the panel.
  test('shows both charts whole on a phone while drawing', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone')
    await page.setViewportSize({ width: 390, height: 844 })
    await start(page)
    await addPoints(page, isMobile, 4)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    const size = async () => (await middle(page.locator('.track-panel'))).height
    const before = await size()
    const whole = async () => {
      const body = await middle(page.locator('.track-panel__body'))
      for (const name of ['elevation', 'slope']) {
        const plot = await middle(page.locator(`.chart__plot--${name}`))
        expect(plot.y - plot.height / 2, name).toBeGreaterThanOrEqual(body.y - body.height / 2)
        expect(plot.y + plot.height / 2, name).toBeLessThanOrEqual(body.y + body.height / 2)
      }
    }
    await whole()
    await chart(page).focus()
    await page.keyboard.press('ArrowRight')
    await whole()
    expect(await size()).toBe(before)
  })

  // The mark is a place read on the line before: it may be off the one being dragged.
  test('takes the chart’s mark off the map while a point is dragged', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same on a phone, where the chart is folded')
    await start(page)
    await addPoints(page, isMobile, 3)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    await chart(page).focus()
    await page.keyboard.press('Home')
    await expect(page.locator('.track-mark')).toBeVisible()
    const handle = await middle(handles(page).nth(2))
    await page.mouse.move(handle.x, handle.y)
    await page.mouse.down()
    await page.mouse.move(handle.x - 40, handle.y + 30, { steps: 5 })
    await expect(page.locator('.track-mark')).toHaveCount(0)
    await page.mouse.up()
  })

  test('the region card waits while drawing', async ({ page, isMobile }) => {
    await mockBulletin(page)
    await ready(page, `/${HASH}`)
    await pickView(page, 'Avalanche')
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toBeVisible()
    await draw(page).click()
    await expect(card(page)).toHaveCount(0)
    await expect(legend(page)).toBeVisible()
    await addPoints(page, isMobile, 2)
    await expect(card(page)).toHaveCount(0)
    await button(page, 'Done').click()
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toBeVisible()
  })

  // The line on the map already reaches the new point: what is not yet read may be the steepest.
  test('says it is reading while the figures are not of the line shown', async ({
    page,
    isMobile,
  }) => {
    // Holds back a request to the worker, as a slow read would hold back its answer.
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage
      const held = window as { held?: (() => void)[] }
      Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
        const send = () => Reflect.apply(post, this, args)
        if (held.held) held.held.push(send)
        else send()
      }
    })
    let open = () => {}
    const tiles = new Promise<void>((resolve) => {
      open = resolve
    })
    // Held from here on: the map has its own tiles by now, the worker has none. Its requests go
    // through the context.
    await start(page)
    await page.context().route('https://download.mapterhorn.com/6-32-23.pmtiles', async (route) => {
      await tiles
      await route.fallback()
    })
    await addPoints(page, isMobile, 2)
    const reading = panel(page).getByText('Reading terrain data')
    // No chart yet, only the reading of the terrain.
    await unfoldCharts(page)
    await expect(reading).toBeVisible()
    await expect(figure(page, 'Distance')).toHaveText('–')
    await expect(panel(page)).not.toContainText('two points apart')
    open()
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    await expect(reading).toHaveCount(0)

    // One more point, with the charts folded on a phone and open elsewhere.
    if (isMobile) await button(page, 'Charts').click()
    const height = async () => (await middle(page.locator('.track-panel'))).height
    const before = await height()
    await page.evaluate((center) => {
      ;(window as { held?: (() => void)[] }).held = []
      window.__ubacMap?.jumpTo({ center })
    }, at(620))
    await button(page, 'Add centre').click()
    await expect(handles(page)).toHaveCount(3)
    await expect(reading).toBeVisible()
    await expect(figure(page, 'Distance')).toHaveText('–')
    if (!isMobile) await expect(page.locator('.profile__charts')).toHaveCSS('opacity', '0.35')
    expect(await height()).toBeCloseTo(before, 0)
    await page.evaluate(() => {
      const held = window as { held?: (() => void)[] }
      const sends = held.held ?? []
      delete held.held
      for (const send of sends) send()
    })
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    await expect(reading).toHaveCount(0)
  })

  test('says it is reading while a trimmed GPX is not yet measured', async ({ page }) => {
    // Holds back the request for a trim, as a slow read would hold back its answer.
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (this: Worker, ...args: unknown[]) {
        const held = (window as { holdTrim?: boolean }).holdTrim
        const message = args[0] as { trim?: unknown }
        if (held && message.trim !== undefined) return
        Reflect.apply(post, this, args)
      }
    })
    await ready(page)
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(
        `<gpx><trk><trkseg>${[at(200), at(420)]
          .map(([lng, lat]) => `<trkpt lat="${lat}" lon="${lng}"/>`)
          .join('')}</trkseg></trk></gpx>`,
      ),
    })
    const gpx = page.getByRole('region', { name: 'Open track' })
    const distance = gpx.locator('.profile__figure', { hasText: 'Distance' }).locator('dd')
    await expect(distance).not.toHaveText('–')
    const toggle = gpx.getByRole('button', { name: 'Charts and trim' })
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
    await page.evaluate(() => Object.assign(window, { holdTrim: true }))
    await gpx.getByRole('slider', { name: 'Trim start' }).fill('300')
    await expect(gpx.getByText('Reading terrain data')).toBeVisible()
    await expect(distance).toHaveText('–')
    await page.evaluate(() => Object.assign(window, { holdTrim: false }))
    await gpx.getByRole('slider', { name: 'Trim start' }).fill('310')
    await expect(distance).not.toHaveText('–')
    await expect(gpx.getByText('Reading terrain data')).toHaveCount(0)
  })

  test('a second finger or a cut gesture leaves the dragged point where it was', {
    tag: '@chromium-phone',
  }, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'fingers')
    await start(page)
    await addPoints(page, isMobile, 2)
    await expect.poll(async () => (await onMap(page)).length).toBe(2)
    const line = await onMap(page)
    const handle = await middle(handles(page).nth(1))
    const cdp = await page.context().newCDPSession(page)
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      ...points: [number, number][]
    ) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: points.map(([x, y], id) => ({ x, y, id })),
      })
    const { x, y } = handle

    await touch('touchStart', [x, y])
    await touch('touchMove', [x - 20, y + 10])
    await touch('touchStart', [x - 20, y + 10], [x - 180, y + 60])
    await touch('touchMove', [x - 40, y + 20], [x - 200, y + 80])
    await touch('touchEnd')
    await expect.poll(() => onMap(page)).toEqual(line)

    await terrainLoaded(page)
    const again = await middle(handles(page).nth(1))
    await touch('touchStart', [again.x, again.y])
    await touch('touchMove', [again.x - 30, again.y + 20])
    await touch('touchCancel')
    await expect.poll(() => onMap(page)).toEqual(line)
    // The next gesture moves the map, not the point.
    await touch('touchStart', [60, 470])
    await touch('touchMove', [120, 480])
    await touch('touchEnd')
    await expect.poll(() => onMap(page)).toEqual(line)
    await expect(handles(page)).toHaveCount(2)
    await cdp.detach()
  })

  test('keeps a drawn line the map could not draw, and says so', async ({ page, isMobile }) => {
    await ready(page)
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) return
      const add = map.addSource.bind(map)
      map.addSource = (id, source) => {
        if (id === 'ubac-track') throw new Error('no source')
        return add(id, source)
      }
      Object.assign(window, {
        mendMap: () => {
          map.addSource = add
        },
      })
    })
    await draw(page).click()
    await terrainLoaded(page)
    await addPoints(page, isMobile, 2)
    await expect(panel(page)).toContainText('The line could not be drawn on the map.')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(handles(page)).toHaveCount(2)
    await page.evaluate(() => (window as unknown as { mendMap: () => void }).mendMap())
    await addPoints(page, isMobile, 3)
    await expect(panel(page)).not.toContainText('could not be drawn')
  })

  // SC-001: the chart and the point card read the same degrees and elevation at the same place.
  test('agrees with the point card at 50 points (SC-001)', { tag: '@real-map' }, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the reading does not depend on the screen')
    await start(page)
    await addPoints(page, isMobile, 5)
    await button(page, 'Done').click()
    await showCharts(page)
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
      const mark = page.locator('.track-mark')
      const lng = Number(await mark.getAttribute('data-lng'))
      const lat = Number(await mark.getAttribute('data-lat'))
      await page.evaluate(
        ([lng, lat]) => {
          const map = window.__ubacMap
          if (!map) throw new Error('map is not exposed')
          const point = map.project([lng, lat])
          map.fire('click', { lngLat: { lng, lat }, point, originalEvent: new MouseEvent('click') })
        },
        [lng, lat] as const,
      )
      const match = /elevation (\d+ m), terrain slope (\d+\.\d°)/.exec(text)
      if (!match) throw new Error(`no reading in "${text}"`)
      await expect(page.locator('[data-readout-status]')).toHaveText(
        new RegExp(
          `^Elevation ${match[1]}\\. Slope ${match[2]?.replace('.', '\\.')}\\. Aspect [^.]+\\.$`,
        ),
      )
      checked++
    }
    expect(checked).toBe(50)
  })

  // SC-002: a line of about 5 km, with its terrain already read.
  test('draws the charts of a 5 km line in time (SC-002)', {
    tag: ['@real-map', '@chromium'],
  }, async ({ page, isMobile }) => {
    await start(page, VIEW.replace('#14', '#12'))
    // At this zoom a pixel is 14 m.
    const view = page.viewportSize() ?? { width: 0, height: 0 }
    const corners =
      view.width > 720
        ? [
            { x: 600, y: 330 },
            { x: 770, y: 570 },
            { x: 800, y: 330 },
          ]
        : [
            { x: 130, y: 500 },
            { x: 280, y: 590 },
            { x: 290, y: 500 },
          ]
    for (const corner of corners) await tap(page, isMobile, corner)
    await expect(handles(page)).toHaveCount(3)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(isMobile ? 3000 : 5000)
    const whole = await figure(page, 'Distance').innerText()
    const third = (await points(page))[2] as [number, number] | undefined
    if (!third) throw new Error('no third point')
    await button(page, 'Undo').click()
    await expect(figure(page, 'Distance')).not.toHaveText(whole)
    // From the point to the figures and both charts of the longer line: one render has them all.
    const took = await page.evaluate(
      ([point, whole]) => {
        const [lng, lat] = point
        return new Promise<number>((resolve) => {
          const from = performance.now()
          new MutationObserver((_, observer) => {
            if (document.querySelector('.profile__figure dd')?.textContent !== whole) return
            observer.disconnect()
            requestAnimationFrame(() => resolve(performance.now() - from))
          }).observe(document.body, { subtree: true, childList: true, characterData: true })
          const map = window.__ubacMap
          if (!map) throw new Error('map is not exposed')
          map.fire('click', {
            lngLat: { lng, lat },
            point: map.project([lng, lat]),
            originalEvent: new MouseEvent('click'),
          })
        })
      },
      [third, whole] as const,
    )
    expect(took).toBeLessThan(isMobile ? 2000 : 1000)
  })

  // SC-003: neither the chart nor a dragged point renders React for each frame.
  test('moves along the chart and drags without a render per frame (SC-003)', {
    tag: ['@real-map', '@chromium'],
  }, async ({ page, isMobile }) => {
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
    const commits = () =>
      page.evaluate(
        () =>
          (window as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: { commits: number } })
            .__REACT_DEVTOOLS_GLOBAL_HOOK__.commits,
      )
    await start(page)
    await addPoints(page, isMobile, 3)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    await chart(page).focus()
    const before = await commits()
    expect(before).toBeGreaterThan(0)
    const times = await page.evaluate(() => {
      const slider = document.querySelector('.chart')
      return Array.from({ length: 50 }, () => {
        const from = performance.now()
        slider?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
        return performance.now() - from
      }).sort((a, b) => a - b)
    })
    expect(times[25]).toBeLessThan(4)
    expect(await commits()).toBe(before)
    // A drag of 60 frames: the line follows at once, React only a few times a second.
    const handle = await middle(handles(page).nth(2))
    const dragged = await commits()
    const from = Date.now()
    await drag(page, isMobile, handle, { x: handle.x - 30, y: handle.y + 30 })
    const allowed = 4 * (Math.ceil((Date.now() - from) / 150) + 2)
    expect((await commits()) - dragged).toBeLessThan(allowed)
  })

  for (const { width, height } of [
    { width: 1440, height: 900 },
    // Narrow wide layouts, where the top row meets the compass.
    { width: 1024, height: 768 },
    { width: 800, height: 900 },
    // A phone held sideways, with rules of its own while drawing.
    { width: 844, height: 390 },
    { width: 390, height: 844 },
    { width: 390, height: 664 },
  ]) {
    test(`covers no control at ${width}x${height} while drawing`, {
      tag: sizeTag(width < 721),
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await mockBulletin(page)
      const aerial = await mockAerial(page)
      // Down, for the tallest legend of the aerial view.
      for (const service of ['pnoa', 'ign', 'icgc'] as const) aerial.down.add(service)
      await start(page)
      await button(page, 'Add centre').click()
      await page.locator('canvas.maplibregl-canvas').press('ArrowRight')
      await button(page, 'Add centre').click()
      const phone = width < 721
      const untitled = phone || height <= 500
      const names = [
        'Add centre',
        'Follow paths',
        'Undo',
        'Clear',
        'Done',
        ...(untitled ? [] : ['Remove line']),
      ]
      for (const name of names) {
        const box = await middle(panel(page).getByRole('button', { name, exact: true }))
        expect(Math.min(box.width, box.height), name).toBeGreaterThanOrEqual(48)
      }
      const box = await middle(draw(page))
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(48)
      await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
      const controls = [
        '.brand',
        '.view-picker__button',
        '.draw-line',
        '.open-track',
        width > 720 ? '.search__field' : '.search__open',
        ...(phone ? [] : ['.compass']),
        // Held sideways it leaves its room to the line's panel.
        ...(height > 500 ? ['.segmented'] : []),
        '.maplibregl-ctrl-attrib',
        '.legend',
        '.track-panel',
      ]
      const clear = async (shown: string[]) => {
        const boxes = await Promise.all(
          shown.map(async (selector) => ({
            selector,
            ...(await middle(page.locator(selector))),
          })),
        )
        for (const [i, a] of boxes.entries()) {
          // The whole row is on the screen.
          expect(a.x + a.width / 2, a.selector).toBeLessThanOrEqual(width)
          expect(a.x - a.width / 2, a.selector).toBeGreaterThanOrEqual(0)
          for (const b of boxes.slice(i + 1)) {
            const covered =
              a.x - a.width / 2 < b.x + b.width / 2 &&
              b.x - b.width / 2 < a.x + a.width / 2 &&
              a.y - a.height / 2 < b.y + b.height / 2 &&
              b.y - b.height / 2 < a.y + a.height / 2
            expect(covered, JSON.stringify([a, b])).toBe(false)
          }
        }
      }
      for (const view of ['Relief', 'Slope', 'Elevation', 'Avalanche', 'Aerial'] as const) {
        await pickView(page, view)
        await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden()
        // The elevation legend says nothing about safety: it waits on a phone held upright.
        const shown = controls.filter((c) => c !== '.legend' || !(phone && view === 'Elevation'))
        await expect(() => clear(shown)).toPass({ timeout: 15_000 })
        await expect(panel(page).getByText(AVALANCHE)).toBeInViewport({ ratio: 1 })
        await expect(panel(page).getByText(SKETCH)).toBeInViewport({ ratio: 1 })
        await expect(button(page, 'Done')).toBeInViewport({ ratio: 1 })
        await expect(figure(page, 'Distance')).toBeInViewport({ ratio: 1 })
        // Map left to draw on, under the panel and over the legend.
        if (phone) {
          const above = await middle(page.locator('.track-panel'))
          const below = await middle(
            page.locator(view === 'Elevation' ? '.chrome--bottom .segmented' : '.legend'),
          )
          // The key of the line's colours takes some of it on a short phone.
          expect(below.y - below.height / 2 - (above.y + above.height / 2), view).toBeGreaterThan(
            height > 700 ? 96 : 72,
          )
        }
      }
    })
  }

  test('keeps the key and the warnings in sight while drawing on short phones', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone layout')
    await mockSlopedDem(page, { bands: VALLEY, coarse: true })
    await start(page)
    await addPoints(page, isMobile, 3)
    await expect(panel(page).getByText('Coarser elevation data')).toBeVisible()
    for (const [width, height] of [
      [320, 568],
      [390, 664],
      [667, 375],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      const at = `${width}x${height}`
      for (const text of [
        'Slope is not avalanche danger.',
        'No data',
        'Coarser elevation data',
        'Terrain above and beside the line can avalanche too.',
      ]) {
        await expect(panel(page).getByText(text), `${text} at ${at}`).toBeInViewport({
          ratio: 0.95,
        })
      }
      const done = panel(page).getByRole('button', { name: 'Done' })
      await done.scrollIntoViewIfNeeded()
      await expect(done, at).toBeInViewport({ ratio: 0.95 })
      const body = await panel(page).locator('.track-panel__body').boundingBox()
      // A row, also with the longest key.
      expect(body?.height, at).toBeGreaterThan(32)
      await panel(page).evaluate((element) => element.scrollTo(0, 0))
    }
  })

  test('says on a phone too that the steepest is not known', async ({ page, isMobile }) => {
    await mockSlopedDem(page, { bands: VALLEY })
    // From farther away, so that the line runs out of the relief there is data for.
    await start(page, VIEW.replace('#14', '#12'))
    await addPoints(page, isMobile, 4)
    await showCharts(page)
    const none = panel(page).getByText('Steepest: no data for part of the line.')
    await expect(none).toBeVisible()
  })

  test('matches the visual baseline', async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
    await start(page)
    // What is checked is the chrome and the points: a runner without a GPU still drawing terrain
    // cannot hold still for the shot. Before the points: a tap on relief that is still arriving lands
    // somewhere else, and every figure of the line moves with it.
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
    await addPoints(page, isMobile, 4)
    await showCharts(page)
    await expect.poll(() => metres(page)).toBeGreaterThan(0)
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
    if (!isMobile)
      await expect(panel(page).getByText('Slope is not avalanche danger.')).toBeInViewport({
        ratio: 1,
      })
    await expect(page).toHaveScreenshot('draw-line.png', { stylePath: screenshotCss })
  })
})
