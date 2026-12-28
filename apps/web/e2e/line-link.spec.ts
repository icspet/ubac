import { fileURLToPath } from 'node:url'
import { prepareLink } from '../../../packages/map-engine/src/track/link'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

// Card #163: a link that carries a line. Every line here is invented, over an invented relief.

const NOTE = 'A shared line is not advice, and not checked for today.'
const LINE_WARNING = 'Terrain above and beside the line can avalanche too.'
const SEEN = 'Anyone with the link can see this line.'
const BAD = 'The line in this link could not be read.'
const SIMPLIFIED = 'Simplified for the link: short steep parts can be missing.'
const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))

/** The link of an invented drawn line with a stretch that follows no path. */
function drawnLink() {
  const line = [20, 120, 200, 280].map((row, i) => at(row, 256 + (i % 2) * 40))
  const made = prepareLink(
    {
      lines: [line],
      straight: [line.slice(1, 3)],
      drawn: true,
      paths: true,
    },
    '/',
  )()
  return made.url ?? ''
}

function gpx() {
  const points = [20, 120, 200, 280, 360, 440]
    .map((row, i) => {
      const [lng, lat] = at(row, 256 + (i % 2) * 40)
      return `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"><ele>${2800 - i * 100}</ele></trkpt>`
    })
    .join('')
  return {
    name: 'private-name.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      `<gpx version="1.1" creator="test"><trk><name>Secret hut run</name><trkseg>${points}</trkseg></trk></gpx>`,
    ),
  }
}

const panel = (page: Page) => page.getByRole('region', { name: 'Open track' })
const distance = (page: Page) =>
  panel(page).locator('.profile__figure', { hasText: 'Distance' }).locator('dd')
const share = (page: Page) => panel(page).getByRole('button', { name: 'Copy link' })
const nameField = (page: Page) => panel(page).getByRole('textbox', { name: 'Name' })
const ready = (page: Page) => page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })

/** The points of the line on the map. */
const drawnPoints = (page: Page) =>
  page.evaluate(async () => {
    const source = window.__ubacMap?.getSource('ubac-track') as unknown as
      | { getData: () => Promise<{ geometry?: { coordinates: number[][][] } }> }
      | undefined
    return (await source?.getData())?.geometry?.coordinates ?? []
  })

async function setUp(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
  await mockSlopedDem(page)
}

async function openFile(page: Page) {
  await page.goto('/')
  await ready(page)
  await page.locator('input[type=file]').setInputFiles(gpx())
  await expect(distance(page)).toBeVisible()
}

async function trim(page: Page) {
  const toggle = panel(page).getByRole('button', { name: 'Charts and trim' })
  if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click()
  const whole = await distance(page).innerText()
  await panel(page).getByRole('slider', { name: 'Trim start' }).fill('300')
  await expect(distance(page)).not.toHaveText(whole)
}

/** Opens the box, types `name` if any, copies and gives the link copied. */
async function copy(page: Page, name?: string) {
  await share(page).click()
  await expect(panel(page)).toContainText(SEEN)
  await expect(nameField(page)).toHaveValue('')
  if (name) await nameField(page).fill(name)
  await share(page).click()
  await expect(panel(page).getByRole('status').filter({ hasText: 'Link copied' })).toBeVisible()
  return page.evaluate(() => navigator.clipboard.readText())
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await setUp(page)
})

test('a trimmed line opens from its link, the same and with no name', async ({ page, context }) => {
  await openFile(page)
  await trim(page)
  const length = await distance(page).innerText()
  const sent = await drawnPoints(page)
  const link = await copy(page)
  expect(link).toMatch(/^http:\/\/localhost:\d+\/#line=[A-Za-z0-9_-]+$/)
  expect(link.length).toBeLessThanOrEqual(2000)

  const friend = await context.newPage()
  await setUp(friend)
  const requests: string[] = []
  friend.on('request', (request) =>
    requests.push(`${request.url()} ${request.headers().referer ?? ''}`),
  )
  await friend.goto(link)
  await ready(friend)
  await expect(panel(friend).getByRole('heading', { name: 'Shared line' })).toBeVisible()
  await expect(panel(friend)).not.toContainText('Secret hut run')
  await expect(distance(friend)).toHaveText(length)
  await expect(panel(friend)).toContainText(NOTE)
  await expect(panel(friend)).toContainText(LINE_WARNING)
  await expect(panel(friend)).not.toContainText(/safe|easy|recommended/i)
  await expect(panel(friend).locator('.steep-key')).toContainText('Slope is not avalanche danger.')
  await expect(panel(friend).getByRole('button', { name: 'Export GPX' })).toBeEnabled()

  // The same line, to about a metre.
  const got = await drawnPoints(friend)
  const [a, b] = [sent[0] ?? [], got[0] ?? []]
  for (const end of [0, -1]) {
    expect(b.at(end)?.[0]).toBeCloseTo(a.at(end)?.[0] ?? 0, 4)
    expect(b.at(end)?.[1]).toBeCloseTo(a.at(end)?.[1] ?? 0, 4)
  }

  // The line has left the address, and moving the map loses nothing.
  expect(friend.url()).not.toContain('line=')
  const map = await friend.locator('canvas.maplibregl-canvas').boundingBox()
  await friend.mouse.click(map?.width ? map.width / 4 : 100, 300)
  await friend.keyboard.press('ArrowUp')
  await friend.evaluate(() => window.__ubacMap?.panBy([80, 80], { duration: 0 }))
  await expect.poll(() => new URL(friend.url()).hash).toMatch(/^#\d/)
  await expect(distance(friend)).toHaveText(length)

  // Nothing of the line went out with any request.
  const code = link.slice(link.indexOf('#line=') + 6)
  expect(requests.filter((r) => r.includes('line=') || r.includes(code.slice(8, 40)))).toEqual([])
})

test('carries the name only when typed, and closes with Escape', async ({ page, context }) => {
  await openFile(page)
  await share(page).click()
  await page.keyboard.press('Escape')
  await expect(panel(page).getByText(SEEN)).toHaveCount(0)
  await expect(share(page)).toBeFocused()
  const link = await copy(page, 'Sunday tour')
  const friend = await context.newPage()
  await setUp(friend)
  await friend.goto(link)
  await ready(friend)
  await expect(
    panel(friend).getByRole('heading', { name: 'Shared line: Sunday tour' }),
  ).toBeVisible()
})

test('opens a link put in the address of the page already open', async ({ page }) => {
  await openFile(page)
  const link = await copy(page, 'Again')
  await panel(page).getByRole('button', { name: 'Remove line' }).click()
  await expect(panel(page)).toHaveCount(0)
  await page.evaluate((url) => {
    window.location.hash = new URL(url).hash
  }, link)
  await expect(panel(page).getByRole('heading', { name: 'Shared line: Again' })).toBeVisible()
  expect(page.url()).not.toContain('line=')
})

test('says so when a line does not fit a link', { tag: '@light-map' }, async ({ page }) => {
  // Invented zigzags, far more of them than a link holds.
  const points = Array.from({ length: 1700 }, (_, i) => {
    const [lng, lat] = at(20 + (i % 400), i % 2 ? 251 : 261)
    return `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"/>`
  }).join('')
  await page.goto('/')
  await ready(page)
  await page.locator('input[type=file]').setInputFiles({
    ...gpx(),
    buffer: Buffer.from(`<gpx version="1.1"><trk><trkseg>${points}</trkseg></trk></gpx>`),
  })
  await share(page).click()
  await expect(panel(page)).toContainText('This line is too long for a link.')
  await expect(share(page)).toHaveCount(0)
})

test('says that a simplified line is so, before it is copied and once opened', async ({
  page,
  context,
}) => {
  // Invented switchbacks: more points than a link holds, each within metres of a straighter line.
  const points = Array.from({ length: 900 }, (_, i) => {
    const [lng, lat] = at(20 + i * 0.5, 256 + Math.abs((i % 40) - 20) * 3 + (i % 2))
    return `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"/>`
  }).join('')
  await page.goto('/')
  await ready(page)
  await page.locator('input[type=file]').setInputFiles({
    ...gpx(),
    buffer: Buffer.from(`<gpx version="1.1"><trk><trkseg>${points}</trkseg></trk></gpx>`),
  })
  await share(page).click()
  await expect(panel(page).getByText(SIMPLIFIED)).toBeVisible()
  await share(page).click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const friend = await context.newPage()
  await setUp(friend)
  await friend.goto(link)
  await ready(friend)
  await expect(panel(friend).locator('.track-panel__note')).toContainText(SIMPLIFIED)
  const download = friend.waitForEvent('download')
  await panel(friend).getByRole('button', { name: 'Export GPX' }).click()
  const file = await (await download).createReadStream()
  const text = Buffer.concat(await file.toArray()).toString()
  expect(text).toContain(`${NOTE} ${SIMPLIFIED}`)
})

test('brings the sketch and paths notes and the dashes of a drawn line', async ({ page }) => {
  await page.goto(drawnLink())
  await ready(page)
  await expect(panel(page)).toContainText('A sketch, not checked on the ground.')
  await expect(panel(page)).toContainText('Paths from OpenStreetMap.')
  await expect(panel(page)).not.toContainText(SIMPLIFIED)
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const source = window.__ubacMap?.getSource('ubac-track') as unknown as
          | { getData: () => Promise<{ features?: { properties: { straight?: boolean } }[] }> }
          | undefined
        return (await source?.getData())?.features?.map((f) => f.properties.straight === true)
      }),
    )
    .toEqual([false, true])
})

test('asks before a link takes a drawn line away', { tag: '@light-map' }, async ({ page }) => {
  await page.goto('/')
  await ready(page)
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  const drawn = page.getByRole('region', { name: 'Drawn line' })
  await drawn.getByRole('button', { name: 'Add centre' }).click()
  await page.locator('canvas.maplibregl-canvas').press('ArrowRight')
  await drawn.getByRole('button', { name: 'Add centre' }).click()
  const open = () =>
    page.evaluate((url) => {
      window.location.hash = new URL(url, window.location.href).hash
    }, drawnLink())
  const ask = page.getByRole('alertdialog')
  await open()
  await expect(ask).toContainText('Opening the shared line removes the drawn line.')
  await ask.getByRole('button', { name: 'Keep line' }).click()
  await expect(drawn).toBeVisible()
  await open()
  await ask.getByRole('button', { name: 'Remove and open' }).click()
  await expect(panel(page).getByRole('heading', { name: 'Shared line' })).toBeVisible()
  await expect(drawn).toHaveCount(0)
})

test('keeps the link when its code cannot be loaded, to try again', { tag: '@light-map' }, async ({
  page,
}) => {
  const code = '**/assets/trackCode-*.js'
  await page.route(code, (route) => route.abort())
  await page.goto(drawnLink())
  await ready(page)
  await expect(page.getByRole('alert')).toContainText('The shared line could not be loaded.')
  await page.unroute(code)
  await page.getByRole('button', { name: 'Try again' }).click()
  await ready(page)
  await expect(panel(page).getByRole('heading', { name: 'Shared line' })).toBeVisible()
})

test('share box matches the visual baseline', async ({ page }) => {
  await openFile(page)
  await share(page).click()
  await expect(share(page)).toBeEnabled()
  // The shot is of the panel: a runner without a GPU still drawing terrain cannot take it in time.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.setTerrain(null)
        for (const { id } of map.getStyle().layers) map.setLayoutProperty(id, 'visibility', 'none')
        map.once('idle', () => resolve())
        map.triggerRepaint()
      }),
  )
  await expect(panel(page)).toHaveScreenshot('share-box.png', { stylePath: screenshotCss })
})

test('a broken link opens the map with one message', { tag: '@light-map' }, async ({ page }) => {
  await page.goto('/#line=AQAAAQACnotaline')
  await ready(page)
  await expect(page.getByRole('alert')).toHaveText(new RegExp(BAD))
  await expect(page.getByRole('alert')).toHaveCount(1)
  await expect(panel(page)).toHaveCount(0)
  expect(page.url()).not.toContain('line=')
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a link that says only the camera opens there as before', { tag: '@light-map' }, async ({
  page,
}) => {
  await page.goto('/#13/42.63000/0.65000')
  await ready(page)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(panel(page)).toHaveCount(0)
  expect(new URL(page.url()).hash).toBe('#13/42.63/0.65')
})

test('fits a short phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layout')
  await page.setViewportSize({ width: 320, height: 568 })
  await openFile(page)
  await share(page).click()
  for (const part of [
    nameField(page),
    share(page),
    panel(page).getByRole('button', { name: 'Close' }),
  ]) {
    await part.scrollIntoViewIfNeeded()
    const box = await part.boundingBox()
    expect(box?.height).toBeGreaterThanOrEqual(48)
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(320)
  }
  await share(page).click({ trial: true })
})

test('opens a link put in the address as the map writes its own place there', {
  tag: '@light-map',
}, async ({ page }) => {
  await page.goto('/')
  await ready(page)
  await page.evaluate((url) => {
    window.location.hash = new URL(url, window.location.href).hash
    history.replaceState(history.state, '', '/#12/42.6/0.6')
  }, drawnLink())
  await expect(panel(page).getByRole('heading', { name: 'Shared line' })).toBeVisible()
  expect(new URL(page.url()).hash).not.toContain('line=')
})
