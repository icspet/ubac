import { readFileSync } from 'node:fs'
import { encodeLines } from '../../../packages/map-engine/src/fixtures/encode-tile'
import { lngLatOf, TILE_UNITS, toUnits } from '../../../packages/map-engine/src/paths/plane'
import { readRoads } from '../../../packages/map-engine/src/paths/roads'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { FORBIDDEN } from './forbidden'
import { mockDem, mockMapterhorn, serveRanges } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, inSheet, keepPicture, type Page, sizeTag, test } from './test'

test.use({ map: 'light' })

// Spec 015: a drawn line follows paths. The paths are served as the basemap archive's z14 tiles,
// read on the page and searched by the real worker.

const NOTE =
  'Paths from OpenStreetMap. A path can need scrambling or climbing. In winter it can be buried or cross avalanche terrain.'
const NO_PATH = 'No path to follow in the map data. Straight line.'
const UNREAD = 'Cannot load paths. Straight line.'
const BASEMAP = '**/basemap-data/basemap.pmtiles'

type LngLat = [number, number]

const ZOOM = 14
const [LNG, LAT] = at(250)
const VIEW = `/#${ZOOM}/${LAT.toFixed(5)}/${LNG.toFixed(5)}`

/** The place that is `dx`, `dy` screen pixels from the middle of the view (512 px tiles). */
function off(dx: number, dy: number): LngLat {
  const [x, y] = toUnits([LNG, LAT])
  const units = TILE_UNITS / 512
  return lngLatOf([x + dx * units, y + dy * units])
}

/** A path from `A` to `B` that goes down round two corners, and one that touches neither. */
const A = off(-130, 60)
const B = off(130, 60)
const CORNERS = [off(-130, 130), off(130, 130)] as const
/** Above, with no path between it and the others. */
const ALONE = off(0, -40)
const PATHS: LngLat[][] = [[A, ...CORNERS, B]]

/** Serves an archive of z14 tiles. `down` answers 503 until `restore`. */
async function serveTiles(
  page: Page,
  tiles: { z: number; x: number; y: number; data: Uint8Array }[],
) {
  const archive = writePmtiles(tiles, { metadata: { name: 'Paths' } })
  // The writer labels its tiles as PNG; byte 99 of the header is the tile type, 1 is a vector tile.
  archive[99] = 1
  let down = false
  await page.route(BASEMAP, (route) =>
    down
      ? route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } })
      : serveRanges(route, archive),
  )
  return {
    fail: () => {
      down = true
    },
    restore: () => {
      down = false
    },
  }
}

/** The lines as the `roads` layer of the tiles they cross, each tile with its own coordinates. */
function roadTiles(lines: LngLat[][]) {
  const units = lines.map((line) => line.map(toUnits))
  const tile = (value: number) => Math.floor(value / TILE_UNITS)
  const xs = units.flat().map(([x]) => tile(x))
  const ys = units.flat().map(([, y]) => tile(y))
  const tiles = []
  for (let x = Math.min(...xs); x <= Math.max(...xs); x++) {
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const parts = units.map((line) =>
        line.map(([px, py]): [number, number] => [
          Math.round(px - x * TILE_UNITS),
          Math.round(py - y * TILE_UNITS),
        ]),
      )
      tiles.push({ z: ZOOM, x, y, data: encodeLines('roads', [{ tags: { kind: 'path' }, parts }]) })
    }
  }
  return tiles
}

const panel = (page: Page) => page.getByRole('region', { name: 'Drawn line' })
const button = (page: Page, name: string) => panel(page).getByRole('button', { name, exact: true })
const follow = (page: Page) => button(page, 'Follow paths')
const handles = (page: Page) => page.locator('.draw-point')

async function start(page: Page, url = VIEW) {
  await page.goto(url)
  await page.locator('[data-map-ready]').waitFor()
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  await page.waitForFunction(
    () => window.__ubacMap?.areTilesLoaded() && !window.__ubacMap.isMoving(),
  )
  // The places are in the lower half, where the sheet of a phone is.
  if (inSheet(page)) await page.evaluate(() => window.__ubacMap?.panBy([0, 180], { duration: 0 }))
}

const screen = (page: Page, place: LngLat) =>
  page.evaluate((lngLat) => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    const { left, top } = map.getCanvas().getBoundingClientRect()
    const { x, y } = map.project(lngLat)
    return { x: left + x, y: top + y }
  }, place)

async function tap(page: Page, isMobile: boolean, place: LngLat) {
  const { x, y } = await screen(page, place)
  const before = await handles(page).count()
  if (isMobile) await page.touchscreen.tap(x, y)
  else await page.mouse.click(x, y)
  await expect(handles(page)).toHaveCount(before + 1)
}

interface Shown {
  solid: LngLat[][]
  straight: LngLat[][]
}

interface Feature {
  properties: { straight?: boolean }
  geometry: { coordinates: LngLat[][] }
}

/** What the map draws of the line: its solid and its dashed parts. */
const shown = (page: Page): Promise<Shown> =>
  page.evaluate(async () => {
    const source = window.__ubacMap?.getSource('ubac-track') as unknown as
      | { getData: () => Promise<Feature | { features: Feature[] }> }
      | undefined
    const data = await source?.getData()
    const features = !data ? [] : 'features' in data ? data.features : [data]
    const parts = (straight: boolean) =>
      features
        .filter((f) => Boolean(f.properties.straight) === straight)
        .flatMap((f) => f.geometry.coordinates)
    return { solid: parts(false), straight: parts(true) }
  })

/** Whether the line drawn goes through a place, within a few metres. */
const through = (lines: LngLat[][], [lng, lat]: LngLat) =>
  lines.flat().some(([x, y]) => Math.abs(x - lng) < 5e-5 && Math.abs(y - lat) < 5e-5)

const followsCorners = async (page: Page) => {
  const { solid } = await shown(page)
  return CORNERS.every((corner) => through(solid, corner))
}

const distance = async (page: Page) => {
  const text = await panel(page)
    .locator('.profile__figure', { hasText: 'Distance' })
    .locator('dd')
    .innerText()
  return Number.parseFloat(text) * (text.includes('km') ? 1000 : 1)
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
  await mockSlopedDem(page)
})

test.describe('follow paths', () => {
  test('is off at first; on, a stretch goes along the path, with its figures and GPX', async ({
    page,
    isMobile,
  }) => {
    await serveTiles(page, roadTiles(PATHS))
    await start(page)
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(panel(page)).not.toContainText(NOTE)
    const box = await follow(page).boundingBox()
    expect(Math.min(box?.width ?? 0, box?.height ?? 0)).toBeGreaterThanOrEqual(48)

    await follow(page).click()
    await expect(follow(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(panel(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await tap(page, isMobile, A)
    await tap(page, isMobile, B)
    await expect.poll(() => followsCorners(page)).toBe(true)
    expect((await shown(page)).straight).toEqual([])
    await expect(panel(page)).not.toContainText(NO_PATH)
    // Down, across and up: well over the straight distance, which is some 900 m.
    await expect.poll(() => distance(page)).toBeGreaterThan(1200)
    await expect(panel(page)).not.toContainText(FORBIDDEN)

    await button(page, 'Done').click()
    const download = page.waitForEvent('download')
    await button(page, 'Export GPX').click()
    const gpx = readFileSync((await (await download).path()) as string, 'utf8')
    const written = [...gpx.matchAll(/lat="([^"]+)" lon="([^"]+)"/g)].map(
      ([, lat, lng]): LngLat => [Number(lng), Number(lat)],
    )
    for (const corner of CORNERS) expect(through([written], corner)).toBe(true)
    expect(gpx).toContain(NOTE)
  })

  test('switching it changes no stretch already made; moving and undo', async ({
    page,
    isMobile,
  }) => {
    await serveTiles(page, roadTiles(PATHS))
    await start(page)
    await follow(page).click()
    await tap(page, isMobile, A)
    await tap(page, isMobile, B)
    await expect.poll(() => followsCorners(page)).toBe(true)
    const along = await shown(page)

    await follow(page).click()
    expect(await shown(page)).toEqual(along)
    // The source and the warning stay while a stretch made with it is on the line.
    await expect(panel(page).getByText(NOTE)).toBeVisible()
    await tap(page, isMobile, ALONE)
    await expect.poll(async () => through((await shown(page)).solid, ALONE)).toBe(true)
    expect(await followsCorners(page)).toBe(true)
    expect((await shown(page)).straight).toEqual([])
    await button(page, 'Undo').click()
    await expect.poll(() => shown(page)).toEqual(along)

    // The second point moved with it off: its stretch is free again. Undo brings the path back.
    const from = await screen(page, B)
    const to = { x: from.x, y: from.y - 30 }
    if (isMobile) {
      const cdp = await page.context().newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: typeof to) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] })
      await touch('touchStart', from)
      for (let i = 1; i <= 10; i++) await touch('touchMove', { x: from.x, y: from.y - 3 * i })
      await touch('touchEnd')
    } else {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 10 })
      await page.mouse.up()
    }
    await expect.poll(() => followsCorners(page)).toBe(false)
    await button(page, 'Undo').click()
    await expect.poll(() => shown(page)).toEqual(along)
    await button(page, 'Clear').click()
    await button(page, 'Undo').click()
    await expect.poll(() => shown(page)).toEqual(along)
  })

  test('a point with no path gets a dashed straight stretch, and says so', async ({
    page,
    isMobile,
  }) => {
    await serveTiles(page, roadTiles(PATHS))
    await start(page)
    await follow(page).click()
    await tap(page, isMobile, A)
    await tap(page, isMobile, ALONE)
    await expect(panel(page).getByRole('status').filter({ hasText: NO_PATH })).toBeVisible()
    await expect(button(page, 'Try again')).toHaveCount(0)
    const { solid, straight } = await shown(page)
    expect(solid).toEqual([])
    expect(straight).toHaveLength(1)
    // Dashes, not only another colour.
    const paint = await page.evaluate(() =>
      window.__ubacMap?.getPaintProperty('ubac-track-straight', 'line-dasharray'),
    )
    expect(paint).toBeTruthy()
    await expect(panel(page)).not.toContainText(FORBIDDEN)
  })

  test('paths that cannot be read are said, and read on another try', async ({
    page,
    isMobile,
  }) => {
    const server = await serveTiles(page, roadTiles(PATHS))
    await start(page)
    server.fail()
    await follow(page).click()
    await tap(page, isMobile, A)
    await tap(page, isMobile, B)
    await expect(panel(page)).toContainText(UNREAD)
    await expect(panel(page)).not.toContainText(NO_PATH)
    expect((await shown(page)).straight).toHaveLength(1)
    server.restore()
    await button(page, 'Try again').click()
    await expect.poll(() => followsCorners(page)).toBe(true)
    await expect(panel(page)).not.toContainText(UNREAD)
  })

  test('follows a path of a recorded tile', async ({ page, isMobile }) => {
    // z14/8289/6057 of the basemap (Nuria), only its roads. (c) OpenStreetMap contributors, ODbL.
    const data = readFileSync(
      new URL(
        '../../../packages/map-engine/src/paths/fixtures/roads-14-8289-6057.mvt',
        import.meta.url,
      ),
    )
    const tile = { z: ZOOM, x: 8289, y: 6057 }
    await serveTiles(page, [{ ...tile, data: new Uint8Array(data) }])
    const lines = readRoads({ ...tile, data: new Uint8Array(data).buffer })
    const longest = lines.reduce((a, b) => (b.length > a.length ? b : a))
    const from = lngLatOf(longest[0] as [number, number])
    const to = lngLatOf(longest.at(-1) as [number, number])
    const middle = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] as LngLat
    // Low enough that both ends are clear of the panel, and on a phone over its sheet and credit.
    const up = isMobile ? 0.002 : 0.004
    await start(page, `/#${ZOOM}/${(middle[1] + up).toFixed(5)}/${middle[0].toFixed(5)}`)
    await follow(page).click()
    await tap(page, isMobile, from)
    await tap(page, isMobile, to)
    await expect.poll(async () => (await shown(page)).solid.flat().length).toBeGreaterThan(8)
    expect((await shown(page)).straight).toEqual([])
  })

  // The sizes spec 015 names: a phone upright and one held sideways.
  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ] as const) {
    test(`its control and notices fit at ${width}x${height}`, {
      tag: sizeTag(width < 721),
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await serveTiles(page, roadTiles(PATHS))
      await start(page)
      await follow(page).click()
      await button(page, 'Add centre').click()
      await page.locator('canvas.maplibregl-canvas').press('ArrowRight')
      await button(page, 'Add centre').click()
      await expect(panel(page)).toContainText(NO_PATH)
      await expect(panel(page).getByText(NO_PATH)).toBeInViewport()
      await expect(panel(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
      const boxes = []
      for (const name of ['Add centre', 'Follow paths', 'Undo', 'Clear', 'Done']) {
        await expect(button(page, name)).toBeInViewport({ ratio: 1 })
        const found = await button(page, name).boundingBox()
        if (!found) throw new Error(`${name} has no box`)
        expect(Math.min(found.width, found.height), name).toBeGreaterThanOrEqual(48)
        boxes.push({ name, ...found })
      }
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const covered =
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height
          expect(covered, `${a.name} and ${b.name}`).toBe(false)
        }
      }
      await keepPicture(page, `fit-${width}x${height}`)
    })
  }
})
