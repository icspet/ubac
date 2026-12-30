import { readFile } from 'node:fs/promises'
import { mockAerial } from './aerial-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

// Spec 017, the poster. An invented line over an invented relief.
const line = () => {
  const points = [20, 180, 280, 380]
    .map((row) => at(row))
    .map(([lng, lat]) => `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"/>`)
    .join('')
  const trk = `<trk><name>Name in the file</name><trkseg>${points}</trkseg></trk>`
  return {
    name: 'line.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(`<gpx version="1.1" creator="test">${trk}</gpx>`),
  }
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Poster of the line' })

async function openPoster(page: Page) {
  await mockSlopedDem(page)
  const aerial = await mockAerial(page)
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.locator('input[type=file]').setInputFiles(line())
  const button = page.getByRole('button', { name: 'Make a video, poster or card' })
  await expect(button).toBeEnabled()
  await button.click()
  await page.getByRole('dialog').getByRole('radio', { name: 'Poster' }).check()
  return aerial
}

async function make(page: Page) {
  await dialog(page).getByRole('button', { name: 'Make poster' }).click()
  await dialog(page).getByText('The poster is ready.').waitFor()
}

const preview = (page: Page) => dialog(page).getByRole('img', { name: /^Poster\./ })

test('makes a poster with the typed name, its warning and sources, and saves a PNG', async ({
  page,
}) => {
  await openPoster(page)
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(request.url())
  })
  // Nothing is filled in from the file.
  const name = dialog(page).getByRole('textbox', { name: 'Name, optional' })
  await expect(name).toHaveValue('')
  await expect(dialog(page).getByRole('textbox', { name: 'Date, optional' })).toHaveValue('')
  await name.fill('North face')
  await make(page)

  const alt = await preview(page).getAttribute('alt')
  for (const words of [
    'North face',
    'Distance',
    'Slope is not avalanche danger.',
    'Steepest on the line, estimated',
    '(openstreetmap.org/copyright)',
    '© Mapterhorn (mapterhorn.com/attribution)',
    'PNOA',
  ]) {
    expect(alt).toContain(words)
  }
  expect(alt).not.toContain('Name in the file')
  await expect(dialog(page).getByRole('status')).not.toContainText('did not load')

  const saved = page.waitForEvent('download')
  await dialog(page).getByRole('button', { name: 'Save poster' }).click()
  const download = await saved
  expect(download.suggestedFilename()).toBe('North face.png')
  const file = await readFile(await download.path())
  expect(file.subarray(1, 4).toString()).toBe('PNG')
  expect([file.readUInt32BE(16), file.readUInt32BE(20)]).toEqual([2400, 3200])
  expect(sent).toEqual([])
})

test('says when the photo did not load', async ({ page }) => {
  // A service that is down is asked again and again: the wait for it is cut short.
  await page.addInitScript(() => {
    window.__ubacVideo = { fps: 4, seconds: 1, holdSeconds: 0.25, stops: 2, limitMs: 3000 }
  })
  const aerial = await openPoster(page)
  aerial.down.add('pnoa')
  await make(page)
  await expect(dialog(page).getByRole('status')).toContainText('Part of the photo did not load.')
  await expect(preview(page)).toHaveAttribute('alt', /Part of the photo did not load\./)
})

test('makes it smaller where the device cannot write the large one', async ({ page }) => {
  await page.addInitScript(() => {
    const write = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (done, ...rest) {
      if (this.width === 2400) done(null)
      else write.call(this, done, ...rest)
    }
  })
  await openPoster(page)
  await make(page)
  const size = () =>
    preview(page).evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])
  await expect.poll(size).toEqual([1800, 2400])
})

test('stops when it is cancelled', async ({ page }) => {
  await openPoster(page)
  await dialog(page).getByRole('button', { name: 'Make poster' }).click()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Make poster' })).toBeEnabled()
  await expect(dialog(page).locator('.maplibregl-canvas')).toHaveCount(0)
  await expect(preview(page)).toHaveCount(0)
})

test('keeps the line when its code does not arrive, and tries again', async ({ page }) => {
  const code = '**/assets/LineMaker-*.js'
  await page.route(code, (route) => route.abort())
  await openPoster(page)
  const failed = page.getByRole('dialog').getByRole('alert')
  await expect(failed).toContainText('could not be loaded')
  await expect(page.getByRole('region', { name: 'Open track' })).toBeVisible()
  await page.unroute(code)
  await failed.getByRole('button', { name: 'Try again' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Make poster' })).toBeEnabled()
})

/** Takes the graphics away from the map the poster is drawn on, which is not the one on screen. */
const loseGraphics = (page: Page) =>
  page.waitForFunction(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '.video-dialog__stage .maplibregl-canvas',
    )
    const gl = canvas?.getContext('webgl2')
    if (!gl || gl.isContextLost()) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  })

/** Not whether it is seen: for its first second it is open and out of sight. */
const mapStillDraws = (page: Page) =>
  expect(page.locator('dialog.map-lost')).not.toHaveAttribute('open')

test('tries a smaller one when the graphics are lost while it is made', async ({ page }) => {
  const aerial = await openPoster(page)
  // The first try cannot end before its graphics are gone.
  const release = aerial.hold()
  await dialog(page).getByRole('button', { name: 'Make poster' }).click()
  await expect.poll(() => aerial.asked.length).toBeGreaterThan(0)
  await loseGraphics(page)
  release()
  await dialog(page).getByText('The poster is ready.').waitFor()
  const width = await preview(page).evaluate((img: HTMLImageElement) => img.naturalWidth)
  expect(width).toBe(1800)
  // The map on screen has its own graphics.
  await mapStillDraws(page)
})

test('says that it could not be made when the graphics are lost every time', async ({ page }) => {
  await openPoster(page)
  // As soon as each map is there, before its style.
  await page.evaluate(() => {
    const look = () => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        '.video-dialog__stage .maplibregl-canvas',
      )
      const gl = canvas?.getContext('webgl2')
      if (gl && !gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true })
  })
  await dialog(page).getByRole('button', { name: 'Make poster' }).click()
  await expect(dialog(page).getByText('The poster could not be made.')).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Try again' })).toBeEnabled()
  await mapStillDraws(page)
})
