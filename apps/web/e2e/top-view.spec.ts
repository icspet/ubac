import { mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

// The camera over real heights: the light map has none.
test.use({ map: 'real' })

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

const still = (page: Page) =>
  page.waitForFunction(() => {
    const map = window.__ubacMap
    return Boolean(map?.getLayer('ubac-track-line')) && !map?.isMoving()
  })

async function open(page: Page, elevations = true) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  const chooser = page.waitForEvent('filechooser')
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
  if (covered.width > size.width / 2) expect(top.y).toBeGreaterThan(covered.y + covered.height)
  else expect(top.x).toBeLessThan(covered.x)
  // The line runs up the screen from it.
  for (const point of down) expect(point?.y).toBeLessThan(top.y)
}

/** `ahead`: how many metres down the line the highest point may be. */
async function expectAtTheTop(page: Page, ahead = 0) {
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'true')
  // The camera may be put right once, when the fine terrain has arrived.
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
  const size = page.viewportSize()
  await page.mouse.click(60, (size?.height ?? 0) * 0.6)
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
})

test('uses the measured heights of a file without any, and a drag leaves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, false)
  await expect(topButton(page)).toBeEnabled()
  await topButton(page).click()
  // The real ground of the line, whose highest point is a little down it from its start.
  await expectAtTheTop(page, 100)
  const height = page.viewportSize()?.height ?? 0
  await page.mouse.move(60, height * 0.6)
  await page.mouse.down()
  await page.mouse.move(200, height * 0.6, { steps: 10 })
  await page.mouse.up()
  await expect(topButton(page)).toHaveAttribute('aria-pressed', 'false')
})

test('a trim of the line leaves the view', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page)
  const charts = panel(page).getByRole('button', { name: 'Charts and trim' })
  if ((await charts.getAttribute('aria-expanded')) === 'false') await charts.click()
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
      const name = await panel(page).getByRole('heading').boundingBox()
      expect(name?.width).toBeGreaterThanOrEqual(48)
      const buttons = panel(page).locator('.track-panel__head button')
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
  await page.locator('.draw-line').click()
  await expect(page.getByRole('button', { name: 'Done' })).toBeVisible()
  await expect(topButton(page)).toHaveCount(0)
})
