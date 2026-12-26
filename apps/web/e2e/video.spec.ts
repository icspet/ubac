import { readFile } from 'node:fs/promises'
import { mockAerial } from './aerial-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

// Spec 017. A video of a few frames of an invented line, over an invented relief: a runner with no
// GPU would take many minutes for a whole one. The start of the line has no data.
const FRAMES = 4

function gpx(name = 'Test line') {
  const points = [-60, 20, 180, 280, 380]
    .map((row) => at(row))
    .map(([lng, lat]) => `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"/>`)
    .join('')
  const trk = `<trk><name>${name}</name><trkseg>${points}</trkseg></trk>`
  return {
    name: 'line.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(`<gpx version="1.1" creator="test">${trk}</gpx>`),
  }
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Video of the line' })
const button = (page: Page) =>
  page.getByRole('region', { name: 'Open track' }).getByRole('button', { name: 'Make a video' })

async function open(page: Page) {
  await mockSlopedDem(page, { brokenNorth: true })
  await mockAerial(page)
  await page.addInitScript((frames) => {
    window.__ubacVideo = {
      fps: 4,
      seconds: frames / 4,
      holdSeconds: 0.25,
      stops: 2,
      limitMs: 100_000,
    }
  }, FRAMES)
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.locator('input[type=file]').setInputFiles(gpx())
  await expect(button(page)).toBeEnabled()
}

test('makes a video of the line on the device, and saves it: visual baseline', async ({ page }) => {
  await open(page)
  const camera = () =>
    page.evaluate(() => {
      const map = window.__ubacMap
      return [map?.getCenter().toArray(), map?.getZoom(), map?.getBearing()]
    })
  await expect.poll(() => page.evaluate(() => window.__ubacMap?.isMoving())).toBe(false)
  const before = await camera()
  const sent: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(request.url())
  })
  await button(page).click()
  await expect(dialog(page)).toHaveScreenshot('video-dialog.png')
  // The name can say where and when: it is said before the video is made (FR-006b).
  await expect(dialog(page)).toContainText('The name of the line is in it: Test line')
  await dialog(page).getByRole('button', { name: 'Make video' }).click()
  await expect(dialog(page).getByRole('progressbar')).toBeVisible()
  await dialog(page).getByText('The video is ready.').waitFor()

  const video = dialog(page).locator('video')
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight, v.duration]))
    .toEqual([1080, 1920, FRAMES / 4])
  // Its last frame: the figures of the whole line, and its start hatched.
  await video.evaluate(async (v: HTMLVideoElement) => {
    v.pause()
    v.controls = false
    await new Promise((resolve) => {
      v.onseeked = resolve
      v.currentTime = v.duration - 0.01
    })
  })
  await expect(video).toHaveScreenshot('video-end.png')
  const saved = page.waitForEvent('download')
  await dialog(page).getByRole('button', { name: 'Save video' }).click()
  const download = await saved
  expect(download.suggestedFilename()).toBe('Test line.mp4')
  const file = await readFile(await download.path())
  expect(file.subarray(4, 8).toString()).toBe('ftyp')
  expect(sent).toEqual([])

  await dialog(page).getByRole('button', { name: 'Close the video' }).click()
  await expect(dialog(page)).toHaveCount(0)
  // The map on screen never moved, and only that one is left.
  expect(await camera()).toEqual(before)
  await expect(page.locator('canvas.maplibregl-canvas')).toHaveCount(1)
  await expect(button(page)).toBeFocused()
})

test('stops when it is cancelled, and can start again', async ({ page }) => {
  await open(page)
  await button(page).click()
  await dialog(page).getByRole('button', { name: 'Make video' }).click()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Make video' })).toBeEnabled()
  await expect(dialog(page).locator('.maplibregl-canvas')).toHaveCount(0)
  await expect(dialog(page).locator('video')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)
})

test('says when the browser cannot make videos', { tag: '@light-map' }, async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, 'VideoEncoder')
  })
  await open(page)
  await button(page).click()
  await expect(dialog(page).getByRole('status')).toHaveText('This browser cannot make videos.')
  await expect(dialog(page).getByRole('button', { name: 'Make video' })).toHaveCount(0)
})
