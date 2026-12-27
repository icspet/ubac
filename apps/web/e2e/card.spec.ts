import { readFile } from 'node:fs/promises'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

// Spec 018, the pocket card. Invented lines; the one by the Aneto is over an invented relief.
type Place = [lng: number, lat: number]

const gpx = (places: Place[], name = 'Name in the file') => {
  const points = places
    .map(([lng, lat]) => `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"/>`)
    .join('')
  const trk = `<trk><name>${name}</name><trkseg>${points}</trkseg></trk>`
  return {
    name: 'line.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(`<gpx version="1.1" creator="test">${trk}</gpx>`),
  }
}

const sloped = () => [20, 180, 280, 380].map((row) => at(row))

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card of the line' })
const card = (page: Page) => dialog(page).getByRole('img', { name: /^Pocket card\./ })
const nameField = (page: Page) => dialog(page).getByRole('textbox', { name: 'Name, optional' })

async function openCard(page: Page, file = gpx(sloped())) {
  // No elevation but the invented tile: no other archive is asked. The later route wins.
  await page
    .context()
    .route('https://download.mapterhorn.com/*.pmtiles', (route) =>
      route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }),
    )
  await mockSlopedDem(page)
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.locator('input[type=file]').setInputFiles(file)
  const button = page.getByRole('button', { name: 'Make a video, poster or card' })
  await expect(button).toBeEnabled()
  await button.click()
  await page.getByRole('dialog').getByRole('radio', { name: 'Card' }).check()
}

async function make(page: Page) {
  await dialog(page).getByRole('button', { name: 'Make card' }).click()
  await dialog(page).getByText('The card is ready.').waitFor()
  return (await card(page).getAttribute('alt')) ?? ''
}

test('makes a 1080 x 1920 PNG with the figures, key points, warning, bulletin and sources', async ({
  page,
}) => {
  await openCard(page)
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(request.url())
  })
  // The name is the one the panel shows, in a field where it is read and can be changed.
  await expect(nameField(page)).toHaveValue('Name in the file')
  await nameField(page).fill('North face')
  const words = await make(page)
  for (const expected of [
    'North face',
    'Made on',
    'From a GPX file.',
    'Distance',
    'Ascent',
    'Descent',
    'Highest',
    'Lowest',
    'Steepest',
    'Start',
    'End',
    `${at(20)[1].toFixed(5)}, ${at(20)[0].toFixed(5)}`,
    'Slope is not avalanche danger.',
    'Terrain above and beside the line can avalanche too.',
    'https://',
    '(openstreetmap.org/copyright)',
    '© Mapterhorn (mapterhorn.com/attribution)',
  ]) {
    expect(words).toContain(expected)
  }
  expect(words).not.toContain('Name in the file')
  expect(words).not.toMatch(/\b(safe|safely|easy|recommended)\b/i)

  const saved = page.waitForEvent('download')
  await dialog(page).getByRole('button', { name: 'Save card' }).click()
  const download = await saved
  expect(download.suggestedFilename()).toBe('North face.png')
  const file = await readFile(await download.path())
  expect(file.subarray(1, 4).toString()).toBe('PNG')
  expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([1080, 1920])
  expect(sent).toEqual([])
})

test('says when part of the line has no elevation data', async ({ page }) => {
  // From row 512 on there is no tile: no data.
  await openCard(page, gpx([at(300), at(500), at(700)]))
  const words = await make(page)
  expect(words).toContain('Some terrain data could not be loaded.')
  expect(words).toContain('Ascent and descent leave out the part with no data.')
  expect(words).toContain('Highest and lowest are of the known part only.')
  expect(words).toContain('End No data')
})

test('says that no bulletin is known where there is no service', async ({ page }) => {
  await openCard(
    page,
    gpx([
      [-3.5, 40],
      [-3.5, 40.01],
    ]),
  )
  const words = await make(page)
  expect(words).toContain('No avalanche bulletin known to Ubac for this place.')
})

test('names both services of a line that crosses a border, under a very long name', async ({
  page,
}) => {
  // From Andorra to Catalonia.
  await openCard(
    page,
    gpx(
      [
        [1.681, 42.565],
        [1.681, 42.439],
      ],
      'An invented name of a line that goes on and on, much longer than any card has room for',
    ),
  )
  const words = await make(page)
  expect(words).toContain('https://www.meteo.ad/en/snowstate')
  expect(words).toContain('https://bpa.icgc.cat')
  expect(words).toContain('An invented name of a line')
})

test('says when the warning regions could not be read, and still gives an address', async ({
  page,
}) => {
  await page.route('**/eaws-regions.pmtiles', (route) => route.abort())
  await openCard(page)
  const words = await make(page)
  expect(words).toContain('Ubac could not check')
  expect(words).toContain('https://www.avalanches.org/')
})

test('says that a line drawn here is a sketch, and names no file', async ({ page }) => {
  await mockSlopedDem(page)
  const [lng, lat] = at(250)
  await page.goto(`/#14/${lat.toFixed(5)}/${lng.toFixed(5)}`)
  await page.locator('[data-map-ready]').waitFor()
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  // Its tools say that a tap now adds a point.
  await page.getByRole('button', { name: 'Done' }).waitFor()
  await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded())
  const map = page.locator('.maplibregl-canvas')
  const box = await map.boundingBox()
  if (!box) throw new Error('no map')
  for (const [i, share] of [0.35, 0.5].entries()) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height * share)
    await expect(page.locator('.draw-point')).toHaveCount(i + 1)
  }
  await page.getByRole('button', { name: 'Done' }).click()
  const button = page.getByRole('button', { name: 'Make a video, poster or card' })
  await expect(button).toBeEnabled()
  await button.click()
  await page.getByRole('dialog').getByRole('radio', { name: 'Card' }).check()
  await expect(nameField(page)).toHaveValue('')
  const words = await make(page)
  expect(words).toContain('Drawn in Ubac.')
  expect(words).toContain('A sketch, not checked on the ground.')
  expect(words).not.toContain('A recorded track')
})
