import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn, serveRanges } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

/** A read that failed is said as such, and the words go when the colours arrive (card #245). */

// Inside the tiles of both fixtures, at the zoom where the map asks for slope z12.
const ANETO = '#12/42.6314/0.6563'

const warning = (page: Page) => page.locator('.legend__loading')
const noData = (page: Page) => page.getByText('No slope data here yet')

/**
 * An archive that has a tile everywhere the Pyrenees view looks. Its tiles are never read: the
 * test fails every read after the index.
 */
function pyreneesArchive(): Uint8Array {
  const tiles = []
  const data = new Uint8Array([0])
  for (let z = 8; z <= 13; z++) {
    const x = (lng: number) => Math.floor(((lng + 180) / 360) * 2 ** z)
    const y = (lat: number) =>
      Math.floor(((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z)
    for (let tx = x(-1); tx <= x(4); tx++)
      for (let ty = y(44.5); ty <= y(41); ty++) tiles.push({ z, x: tx, y: ty, data })
  }
  return writePmtiles(tiles)
}

/** While `down`, lets an archive's index be read and fails every read of a tile. */
async function cutTiles(page: Page, url: string) {
  const line = { down: true, failed: 0 }
  await page.route(url, (route) => {
    const index = route.request().headers().range?.startsWith('bytes=0-')
    if (!line.down || index) return route.fallback()
    line.failed++
    return route.abort()
  })
  return line
}

async function start(page: Page, hash = ANETO) {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** While `down`, lets the index and one tile be read, and fails every other read. */
async function cutAllButOne(page: Page, url: string) {
  const line = { down: true, failed: 0, passed: 0 }
  await page.route(url, (route) => {
    const index = route.request().headers().range?.startsWith('bytes=0-')
    if (!line.down || index) return route.fallback()
    if (line.passed++ === 0) return route.fallback()
    line.failed++
    return route.abort()
  })
  return line
}

/** The tiles of a source in the view that are loaded, and counts each time one is read from here on. */
const watchLoaded = (page: Page, source: string) =>
  page.evaluate((source) => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    const tiles = map.style.tileManagers[source]
    const loaded = (tiles?.getIds() ?? []).filter(
      (id) => tiles?.getTileByID(id)?.state === 'loaded',
    )
    window.__reread = []
    map.on('sourcedata', (event) => {
      const key = event.sourceId === source ? event.tile?.tileID.key : undefined
      if (key && loaded.includes(key)) window.__reread?.push(key)
    })
    return loaded
  }, source)

/** Of those tiles, the ones no longer loaded or read again. */
const touched = (page: Page, source: string, loaded: string[]) =>
  page.evaluate(
    ([source, loaded]) => {
      const tiles = window.__ubacMap?.style.tileManagers[source]
      return [
        ...(window.__reread ?? []),
        ...loaded.filter((id) => tiles?.getTileByID(id)?.state !== 'loaded'),
      ]
    },
    [source, loaded] as const,
  )

async function drag(page: Page, dx: number) {
  const box = await page.locator('.maplibregl-canvas').boundingBox()
  if (!box) throw new Error('no canvas')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 3]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + dx, y, { steps: 5 })
  await page.mouse.up()
}

declare global {
  interface Window {
    __reread?: string[]
  }
}

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
  await mockDem(page)
})

test('Slope says that the colours of the Pyrenees view could not be read', async ({ page }) => {
  const archive = pyreneesArchive()
  await page.route('**/slope-data/**', (route) => serveRanges(route, archive))
  const line = await cutTiles(page, '**/slope-data/**')
  await start(page, '')
  await pickView(page, 'Slope')
  // A phone has no zone switcher: there the map is put where that view is.
  const zone = page.locator('.segmented label', { hasText: 'Pyrenees' })
  if (await zone.isVisible()) await zone.click()
  else await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [1.55, 42.62], zoom: 11.6 }))
  await expect.poll(() => line.failed, { timeout: 60_000 }).toBeGreaterThan(0)
  await expect(warning(page)).toHaveText('Colours incomplete', { timeout: 30_000 })
  await expect(noData(page)).toHaveCount(0)
})

test('Slope does not call an unreadable archive an area with no data', async ({ page }) => {
  await page.route('**/slope-data/**', (route) => route.abort())
  await start(page)
  await pickView(page, 'Slope')
  const legend = page.getByRole('region', { name: 'Slope legend' })
  await expect(legend).toHaveAttribute('data-coverage', 'unknown', { timeout: 30_000 })
  await expect(warning(page)).toHaveText('Colours incomplete')
  await expect(noData(page)).toHaveCount(0)
})

test('Slope keeps the warning until a pan by hand brings the colours', async ({ page }) => {
  const line = await cutTiles(page, '**/slope-data/**')
  await start(page)
  await pickView(page, 'Slope')
  await expect(warning(page)).toHaveText('Colours incomplete', { timeout: 60_000 })

  // Still down: the tiles are asked for again, and the words stay.
  const before = line.failed
  await drag(page, 40)
  await expect.poll(() => line.failed, { timeout: 30_000 }).toBeGreaterThan(before)
  await expect(warning(page)).toHaveText('Colours incomplete')

  line.down = false
  await drag(page, -40)
  await expect(warning(page)).toHaveText('', { timeout: 60_000 })
})

test('Slope brings the colours when the connection returns', async ({ page }) => {
  const line = await cutTiles(page, '**/slope-data/**')
  await start(page)
  await pickView(page, 'Slope')
  await expect(warning(page)).toHaveText('Colours incomplete', { timeout: 60_000 })
  line.down = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(warning(page)).toHaveText('', { timeout: 60_000 })
})

test('Elevation says that tiles that failed in another view are missing, until they arrive', async ({
  page,
}) => {
  const line = await cutTiles(page, 'https://download.mapterhorn.com/planet.pmtiles')
  await start(page)
  await expect.poll(() => line.failed, { timeout: 60_000 }).toBeGreaterThan(0)
  // The map has given the tiles up before the view that colours them is picked.
  await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded(), null, { timeout: 60_000 })
  await pickView(page, 'Elevation')
  await expect(warning(page)).toHaveText('Colours incomplete', { timeout: 60_000 })

  line.down = false
  await drag(page, 40)
  await expect(warning(page)).toHaveText('', { timeout: 60_000 })
})

// Each view starts over the line between two tiles of its archive, so that one can load and one fail.
const PARTLY = [
  {
    view: 'Slope',
    source: 'ubac-slope',
    url: '**/slope-data/**',
    hash: '#12/42.6314/0.6152',
  },
  {
    view: 'Elevation',
    source: 'ubac-dem-hillshade',
    url: 'https://download.mapterhorn.com/planet.pmtiles',
    hash: '#12/42.6314/0.7031',
  },
] as const

for (const { view, source, url, hash } of PARTLY) {
  test(`${view} retries the failed tiles and leaves the loaded ones alone`, async ({ page }) => {
    const line = await cutAllButOne(page, url)
    await start(page, hash)
    await pickView(page, view)
    await expect(warning(page)).toHaveText('Colours incomplete', { timeout: 60_000 })
    await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded(), null, { timeout: 60_000 })
    const loaded = await watchLoaded(page, source)
    expect(loaded.length).toBeGreaterThan(0)

    // Still down: the failed tiles are asked for again, and fail.
    const before = line.failed
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect.poll(() => line.failed, { timeout: 30_000 }).toBeGreaterThan(before)
    await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded(), null, { timeout: 60_000 })
    expect(await touched(page, source, loaded)).toEqual([])
    await expect(warning(page)).toHaveText('Colours incomplete')

    line.down = false
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(warning(page)).toHaveText('', { timeout: 60_000 })
    // Not `touched`: a coarse tile that stood in for the failed ones leaves once they are there.
    expect(await page.evaluate(() => window.__reread)).toEqual([])
  })
}
