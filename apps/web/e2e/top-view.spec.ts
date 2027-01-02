import { terrarium } from '../../../packages/map-engine/src/slope/plane-fixture'
import { type PmtilesTile, writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { encodePng } from '../../../packages/slope-build/src/png'
import { serveRanges } from './mapterhorn-mock'
import { mockSlopedDem } from './sloped-dem'
import {
  atDesk,
  expect,
  inSheet,
  type Page,
  pressDraw,
  showCharts,
  showLineButtons,
  test,
} from './test'

// The camera over real heights: the light map has none.
test.use({ map: 'heights' })

// Spec 004, FR-016: stand at the top of a line and look down it. Every file here is invented.

/** Down the north side of the Aneto: the first point is the highest. */
const LINE: [number, number][] = Array.from({ length: 40 }, (_, i) => [
  0.6567 + i * 0.00002,
  42.6315 + i * 0.00027,
])
const [TOP] = LINE as [[number, number]]

function gpx(elevations = true) {
  const points = LINE.map(([lng, lat], i) => {
    const ele = elevations ? `<ele>${3370 - i * 11}</ele>` : ''
    return `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}">${ele}</trkpt>`
  }).join('')
  return {
    name: 'descent.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      `<?xml version="1.0"?><gpx version="1.1" creator="test"><trk><name>Saturday couloir</name><trkseg>${points}</trkseg></trk></gpx>`,
    ),
  }
}

const panel = (page: Page) => page.getByRole('region', { name: 'Open track' })
const topButton = (page: Page) => page.getByRole('button', { name: 'View from the top' })

/** Map with nothing on it: over the sheet of a phone, and beside the panel of a computer. */
const bare = (page: Page): [number, number] => {
  const { width = 0, height = 0 } = page.viewportSize() ?? {}
  return [width - 60, height * 0.4]
}

async function drag(page: Page) {
  const [x, y] = bare(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 140, y, { steps: 10 })
  await page.mouse.up()
}

const still = (page: Page) =>
  page.waitForFunction(() => {
    const map = window.__ubacMap
    return Boolean(map?.getLayer('ubac-track-line')) && !map?.isMoving()
  })

async function open(page: Page, elevations = true) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  const chooser = page.waitForEvent('filechooser')
  await showLineButtons(page)
  await page.getByRole('button', { name: 'Open GPX' }).click()
  await (await chooser).setFiles(gpx(elevations))
  await still(page)
}

/** Where the camera itself is, worked out from what it looks at. */
const camera = (page: Page) =>
  page.evaluate((top) => {
    const map = window.__ubacMap
    if (!map) throw new Error('no map')
    const rad = Math.PI / 180
    const { lng, lat } = map.getCenter()
    const focal =
      map.getContainer().clientHeight / 2 / Math.tan((map.getVerticalFieldOfView() * rad) / 2)
    const distance = (focal * 40_075_017 * Math.cos(lat * rad)) / (512 * 2 ** map.getZoom())
    const back = distance * Math.sin(map.getPitch() * rad)
    const at: [number, number] = [
      lng - (back * Math.sin(map.getBearing() * rad)) / (111_320 * Math.cos(lat * rad)),
      lat - (back * Math.cos(map.getBearing() * rad)) / 111_320,
    ]
    const altitude = map.getCenterElevation() + distance * Math.cos(map.getPitch() * rad)
    return {
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      at,
      altitude,
      overGround: altitude - (map.queryTerrainElevation(at) ?? 0),
      overTop: altitude - (map.queryTerrainElevation(top) ?? 0),
    }
  }, TOP)

/** How far north of the top the camera is, in metres. */
const north = (at: [number, number]) => (at[1] - TOP[1]) * 111_320

/** The top and the first metres down from it are on the screen, clear of the panel. */
async function expectTopInSight(page: Page) {
  const size = page.viewportSize()
  if (!size) throw new Error('no viewport')
  const covered = await panel(page).boundingBox()
  if (!covered) throw new Error('no panel')
  const [top, ...down] = await page.evaluate(
    (line) => line.map((p) => window.__ubacMap?.project(p)),
    LINE.slice(0, 4),
  )
  if (!top) throw new Error('no map')
  // Near the foot of what is free, not at the edge of the screen.
  expect(top.x).toBeGreaterThan(0)
  expect(top.x).toBeLessThan(size.width)
  expect(top.y).toBeGreaterThan(size.height / 2)
  expect(top.y).toBeLessThan(size.height - 40)
  if (atDesk(page)) expect(top.x).toBeGreaterThan(covered.x + covered.width)
  else if (inSheet(page)) expect(top.y).toBeLessThan(covered.y)
  else if (covered.width > size.width / 2) expect(top.y).toBeGreaterThan(covered.y + covered.height)
  else expect(top.x).toBeLessThan(covered.x)
  // The line runs up the screen from it.
  for (const point of down) expect(point?.y).toBeLessThan(top.y)
}

/** `ahead`: how many metres down the line the highest point may be. */
async function expectAtTheTop(page: Page, ahead = 0) {
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'true')
  // The camera is put right as finer terrain arrives.
  await expect(async () => {
    await still(page)
    const { at, altitude, overGround, overTop, pitch, bearing } = await camera(page)
    expect(altitude).toBeGreaterThan(3000)
    expect(overTop).toBeGreaterThan(30)
    expect(overGround).toBeGreaterThan(0)
    // Behind the top, which the line leaves northwards.
    expect(north(at)).toBeLessThan(ahead)
    expect(north(at)).toBeGreaterThan(-300)
    expect(Math.abs(bearing)).toBeLessThan(30)
    expect(pitch).toBeGreaterThan(20)
    expect(pitch).toBeLessThanOrEqual(80.5)
    if (ahead === 0) await expectTopInSight(page)
  }).toPass()
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'true')
}

/** The whole line is on the screen again. */
async function expectFramed(page: Page) {
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
  await still(page)
  const size = page.viewportSize()
  if (!size) throw new Error('no viewport')
  const points = await page.evaluate((line) => line.map((p) => window.__ubacMap?.project(p)), LINE)
  for (const point of points) {
    expect(point?.x).toBeGreaterThan(0)
    expect(point?.x).toBeLessThan(size.width)
    expect(point?.y).toBeGreaterThan(0)
    expect(point?.y).toBeLessThan(size.height)
  }
}

test('flies to the top of the line, and the same button frames it again', async ({ page }) => {
  await open(page)
  const link = page.url()
  await topButton(page).click()
  await expectAtTheTop(page)
  // A place on the line stays out of the link.
  expect(page.url()).toBe(link)
  await topButton(page).click()
  await expectFramed(page)
})

/** The regional archives of Mapterhorn: everything finer than the planet's z12. */
const FINE_TERRAIN = /download\.mapterhorn\.com\/\d+-\d+-\d+\.pmtiles/
/** The degrees of the invented north face that the line goes down, in its fine terrain. */
const FACE = 35

/** One terrain tile of 512 px whose height follows the latitude only. */
async function tile(z: number, y: number, heightAt: (lat: number) => number) {
  const size = 512
  const rgba = new Uint8ClampedArray(size * size * 4)
  for (let row = 0; row < size; row++) {
    const north = Math.PI * (1 - (2 * (y + row / size)) / 2 ** z)
    const [r, g, b] = terrarium(heightAt((Math.atan(Math.sinh(north)) * 180) / Math.PI))
    for (let i = row * size; i < (row + 1) * size; i++) rgba.set([r, g, b, 255], i * 4)
  }
  return new Uint8Array(await encodePng(rgba, size, size))
}

/** An archive of the tiles around the top, `reach` of them each way, at the zooms given. */
async function archive(zooms: number[], reach: number, heightAt: (lat: number) => number) {
  const tiles: PmtilesTile[] = []
  for (const z of zooms) {
    const n = 2 ** z
    const x = Math.floor(((TOP[0] + 180) / 360) * n)
    const y = Math.floor(((1 - Math.asinh(Math.tan((TOP[1] * Math.PI) / 180)) / Math.PI) / 2) * n)
    for (let row = Math.max(0, y - reach); row <= Math.min(n - 1, y + reach); row++) {
      const data = await tile(z, row, heightAt)
      for (let at = Math.max(0, x - reach); at <= Math.min(n - 1, x + reach); at++) {
        tiles.push({ z, x: at, y: row, data })
      }
    }
  }
  return writePmtiles(tiles, { metadata: { name: 'Steps' } })
}

/**
 * Invented terrain in two steps: a coarse one, flat and far under the top, in the planet's archive,
 * and the fine one, a face falling north from the top, in the regional ones. The fine one is held
 * back, or fails, until `arrive` is called.
 */
async function mockTerrainInSteps(page: Page, meanwhile: 'held' | 'fails') {
  const coarse = await archive([...Array(13).keys()], 4, () => 2000)
  const fine = await archive([13, 14, 15], 6, (lat) =>
    Math.max(1000, 3370 + (TOP[1] - lat) * 111_320 * Math.tan((FACE * Math.PI) / 180)),
  )
  let there = false
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  // On the context: the workers ask too.
  await page
    .context()
    .route('**/download.mapterhorn.com/planet.pmtiles', (route) => serveRanges(route, coarse))
  await page.context().route(FINE_TERRAIN, async (route) => {
    if (!there && meanwhile === 'fails') {
      return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } })
    }
    if (!there) await held
    await serveRanges(route, fine)
  })
  return () => {
    there = true
    release()
  }
}

/** Once the map has nothing left to load nor to move: the camera is the same at two idles. */
const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('no map')
        let before = ''
        const wait = () => {
          map.once('idle', () => {
            const now = JSON.stringify([map.getCenter(), map.getZoom(), map.getPitch()])
            if (!map.isMoving() && now === before) return resolve()
            before = now
            wait()
          })
          map.triggerRepaint()
        }
        wait()
      }),
  )

/** Asks for the terrain again, as tiles that arrive on a map at rest: the camera is not moved. */
const reloadTerrain = (page: Page) =>
  page.evaluate(() => {
    const map = window.__ubacMap
    const id = map?.getTerrain()?.source
    const source = id ? map?.getSource(id) : undefined
    if (!source || !('setTiles' in source)) throw new Error('no terrain source')
    const { tiles, setTiles } = source as unknown as {
      tiles: string[]
      setTiles: (tiles: string[]) => void
    }
    setTiles.call(source, [...tiles])
  })

test('stays over the top when the fine terrain arrives during the flight', async ({ page }) => {
  const arrive = await mockTerrainInSteps(page, 'held')
  await open(page)
  // A flight long enough for the terrain to arrive in it, however slow the machine.
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('no map')
    const fly = map.flyTo.bind(map)
    map.flyTo = (options, data) => fly({ ...options, duration: 20_000 }, data)
  })
  await topButton(page).click()
  await page.waitForFunction(() => window.__ubacMap?.isMoving())
  arrive()
  await settled(page)
  await expectAtTheTop(page)
})

test('goes over the top when the fine terrain arrives after the flight', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const arrive = await mockTerrainInSteps(page, 'held')
  await open(page)
  await topButton(page).click()
  await still(page)
  arrive()
  await settled(page)
  await expectAtTheTop(page)
})

test('goes over the top when the fine terrain arrives on a map at rest', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const arrive = await mockTerrainInSteps(page, 'fails')
  await open(page)
  await topButton(page).click()
  // The camera has been put right with the coarse terrain already.
  await settled(page)
  arrive()
  await reloadTerrain(page)
  await settled(page)
  await expectAtTheTop(page)
})

test('leaves the map where a drag put it when the fine terrain arrives', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const arrive = await mockTerrainInSteps(page, 'fails')
  await open(page)
  await topButton(page).click()
  await settled(page)
  await drag(page)
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
  await settled(page)
  const dragged = await page.evaluate(() => window.__ubacMap?.getCenter())
  arrive()
  await reloadTerrain(page)
  await settled(page)
  expect(await page.evaluate(() => window.__ubacMap?.getCenter())).toEqual(dragged)
})

test('stands over the top from a map zoomed far out', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 6 }))
  await still(page)
  await topButton(page).click()
  await expectAtTheTop(page)
})

test('a press on the map that stops the flight leaves the view', async ({ page }) => {
  await open(page)
  await topButton(page).click()
  await page.waitForFunction(() => window.__ubacMap?.isMoving())
  const [x, y] = bare(page)
  await page.mouse.click(x, y)
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
})

test('uses the measured heights of a file without any, and a drag leaves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, false)
  await expect(topButton(page)).toBeEnabled()
  await topButton(page).click()
  // The real ground of the line, whose highest point is a little down it from its start.
  await expectAtTheTop(page, 100)
  await drag(page)
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
})

test('a trim of the line leaves the view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await showCharts(page)
  const end = panel(page).getByRole('slider', { name: 'Trim end' })
  await expect(end).toBeAttached()
  await topButton(page).click()
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'true')
  await end.fill('200')
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
})

test('turns a flat map to 3D and leaves it flat on the way back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  await page.getByRole('button', { name: '3D' }).click()
  await expect.poll(() => page.evaluate(() => window.__ubacMap?.getPitch())).toBe(0)
  await topButton(page).click()
  await expectAtTheTop(page)
  await topButton(page).click()
  await expectFramed(page)
  expect(await page.evaluate(() => window.__ubacMap?.getPitch())).toBe(0)
})

test('remembers the flat map when pressed again on the way back', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: '3D' }).click()
  await expect.poll(() => page.evaluate(() => window.__ubacMap?.getPitch())).toBe(0)
  await topButton(page).click()
  await expectAtTheTop(page)
  await topButton(page).click()
  await page.waitForFunction(() => window.__ubacMap?.isMoving())
  await topButton(page).click()
  await expectAtTheTop(page)
  await topButton(page).click()
  await expectFramed(page)
  await expect.poll(() => page.evaluate(() => window.__ubacMap?.getPitch())).toBe(0)
})

test(
  'the head of the panel holds its buttons and the name on short phones',
  {
    tag: '@light-map',
  },
  async ({ page }, info) => {
    test.skip(info.project.name !== 'mobile', 'sizes of phones')
    await open(page)
    for (const size of [
      { width: 320, height: 568 },
      { width: 390, height: 664 },
    ]) {
      await page.setViewportSize(size)
      const name = await panel(page).getByRole('heading', { level: 2 }).boundingBox()
      expect(name?.width).toBeGreaterThanOrEqual(48)
      const buttons = panel(page).locator('.view-sheet__aside button')
      await expect(buttons).toHaveCount(4)
      let right = (name?.x ?? 0) + (name?.width ?? 0)
      for (const button of await buttons.all()) {
        const box = await button.boundingBox()
        expect(box?.width).toBeGreaterThanOrEqual(48)
        expect(box?.height).toBeGreaterThanOrEqual(48)
        expect(box?.x).toBeGreaterThanOrEqual(right)
        right = (box?.x ?? 0) + (box?.width ?? 0)
      }
      expect(right).toBeLessThanOrEqual(size.width)
    }
  },
)

test('is disabled when nothing says which end is up', { tag: '@light-map' }, async ({ page }) => {
  await mockSlopedDem(page, { down: true })
  await open(page, false)
  await expect(panel(page)).toContainText('terrain')
  await expect(topButton(page)).toBeDisabled()
})

test('is not offered while the drawing tools are up', { tag: '@light-map' }, async ({ page }) => {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await pressDraw(page)
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
  await expect(topButton(page)).toHaveCount(0)
})
