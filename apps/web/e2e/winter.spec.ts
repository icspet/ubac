import { classTileOffset } from './class-offset'
import { drawnLink } from './drawn-link'
import { FORBIDDEN } from './forbidden'
import { mockGlacier, ON_ICE } from './glacier-mock'
import { realErrors } from './known-errors'
import { pickView, stretchRevealLimit, viewPicker } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'
import { expect, frameDrawn, type Locator, type Page, test } from './test'
import { CENTRE, mockWinterDem, ridges } from './winter-mock'

// The drawn winter map (spec 019), over an invented relief.
test.use({ map: 'real' })

const NOTES = [
  "Simulated snow, not today's. It says nothing of depth or stability.",
  'White does not mean skiable. Rock is an estimate from steepness, not a danger limit.',
]
const FAR = 'Zoom in to see the winter drawing'
const OUTSIDE = 'Not drawn outside the Pyrenees and the Alps.'
const FAILED = 'Part of the winter map did not load.'
const SOURCE = 'ubac-winter'
const [LNG, LAT] = CENTRE

const legend = (page: Page) => page.getByRole('region', { name: 'Winter legend' })
const retry = (page: Page) => legend(page).getByRole('button', { name: 'Try again' })
const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })

/** `hash` is zoom/lat/lng, with the bearing and pitch after them where they are not zero. */
const at = (zoom: number, [lng, lat] = CENTRE) => `${zoom}/${lat}/${lng}`

async function open(page: Page, hash: string, query = '') {
  await page.goto(`/?view=winter${query}#${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** Once the map rests, with all the winter tiles it asked for. */
async function rested(page: Page) {
  await expect
    .poll(() => page.evaluate((id) => Boolean(window.__ubacMap?.getSource(id)), SOURCE))
    .toBe(true)
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__ubacMap?.once('idle', () => resolve())
        window.__ubacMap?.triggerRepaint()
      }),
  )
  await expect(page.locator('canvas.reveal-fade')).toHaveCount(0)
  await frameDrawn(page)
}

/** The mean brightness, 0 to 255, of a square in the middle of the window, clear of the chrome. */
async function brightness(page: Page): Promise<number> {
  const size = page.viewportSize() as { width: number; height: number }
  const side = 200
  const png = await page.screenshot({
    scale: 'css',
    clip: { x: (size.width - side) / 2, y: (size.height - side) / 2, width: side, height: side },
  })
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    let sum = 0
    for (let i = 0; i < data.length; i += 4) {
      sum += ((data[i] ?? 0) + (data[i + 1] ?? 0) + (data[i + 2] ?? 0)) / 3
    }
    return sum / (data.length / 4)
  }, png.toString('base64'))
}

/** Snow is far brighter than the map with none: under this there is no white in the square. */
const NO_SNOW = 90

/** On screen, whole, and nothing over it: read without scrolling. */
async function inSight(text: Locator) {
  await expect(text).toBeInViewport({ ratio: 1 })
  await expect
    .poll(() =>
      text.evaluate((element) => {
        const range = document.createRange()
        range.selectNodeContents(element)
        // The two ends and the middle of every line of it.
        return [...range.getClientRects()].every((line) =>
          [line.left + 1, line.left + line.width / 2, line.right - 1].every((x) =>
            element.contains(document.elementFromPoint(x, line.top + line.height / 2)),
          ),
        )
      }),
    )
    .toBe(true)
}

async function bothSentences(page: Page) {
  for (const note of NOTES) await inSight(page.getByText(note).filter({ visible: true }))
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await stretchRevealLimit(page)
  await mockMapterhorn(page)
})

const SIZES = [
  [390, 844],
  [390, 664],
  [844, 390],
  [568, 320],
] as const

// What shares the screen with the sentences.
const CASES = {
  'a glacier in view': async (page: Page) => {
    await mockWinterDem(page, { zooms: [12, 13] })
    await mockGlacier(page)
    await open(page, at(13.3, ON_ICE))
    await expect(page.getByText(/^Glacier[: ]/).filter({ visible: true })).toBeVisible()
  },
  'a failed tile': async (page: Page) => {
    await mockWinterDem(page, { zooms: [12, 13], broken: [{ z: 13, row: 0 }] })
    await open(page, at(13))
    await expect(page.getByText(FAILED)).toBeVisible()
    await inSight(retry(page))
  },
  'the point card open': async (page: Page) => {
    await mockWinterDem(page, { zooms: [12, 13] })
    await open(page, at(13), `&point=${LAT},${LNG}`)
    await expect(card(page).locator('dd').first()).toBeVisible()
  },
  'a line open': async (page: Page) => {
    await mockWinterDem(page, { zooms: [12, 13] })
    await open(page, at(13))
    const link = drawnLink()
    await page.goto(`/?view=winter${link.slice(link.indexOf('#'))}`)
    await page.locator('[data-map-ready]').waitFor()
    await expect(page.getByRole('region', { name: 'Open track' })).toBeVisible()
  },
}

for (const [width, height] of SIZES) {
  test.describe(`at ${width} x ${height}`, { tag: '@light-map' }, () => {
    test.beforeEach(async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone size')
      await page.setViewportSize({ width, height })
    })

    for (const [name, set] of Object.entries(CASES)) {
      test(`shows both sentences with ${name}`, async ({ page }, info) => {
        await set(page)
        await expect(page.getByText(NOTES[0] as string).filter({ visible: true })).toBeVisible()
        await page.screenshot({ path: info.outputPath('sentences.png') })
        await bothSentences(page)
      })
    }
  })
}

test.describe('what the legend says where there is no snow', () => {
  test.beforeEach(async ({ page }) => {
    await mockWinterDem(page, { zooms: [12] })
  })

  test('far, with no white on the map', async ({ page }) => {
    await open(page, at(8))
    await expect(legend(page).getByRole('status')).toHaveText(FAR)
    await page.evaluate(
      () => new Promise<void>((resolve) => window.__ubacMap?.once('idle', () => resolve())),
    )
    expect(await brightness(page)).toBeLessThan(NO_SNOW)
  })

  test('outside the region, with no white on the map', async ({ page }) => {
    const elsewhere: [number, number] = [2.5, 47]
    await mockWinterDem(page, { zooms: [12], centre: elsewhere })
    await open(page, at(12, elsewhere))
    await expect(legend(page).getByRole('status')).toHaveText(OUTSIDE)
    await rested(page)
    expect(await brightness(page)).toBeLessThan(NO_SNOW)
  })

  test('loading, with no white on the map', async ({ page }) => {
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route('**/slope-data/**', async (route) => {
      await gate
      await route.continue().catch(() => {})
    })
    await open(page, at(12))
    await expect(legend(page).locator('.legend__loading')).toHaveText('Drawing')
    expect(await brightness(page)).toBeLessThan(NO_SNOW)
    release()
    await expect(legend(page).locator('.legend__loading')).toHaveText('')
  })

  test('incomplete, when the index of the region cannot be read', async ({ page }) => {
    await page.route('**/slope-data/**', (route) => route.fulfill({ status: 503 }))
    await open(page, at(12))
    await expect(legend(page).locator('.legend__loading')).toHaveText('Incomplete')
    await expect(legend(page).getByRole('status')).toHaveText(FAILED)
    expect(await brightness(page)).toBeLessThan(NO_SNOW)
  })

  // Snow is not drawn where there may be forest or water.
  for (const [name, status, said] of [
    ['missing', 404, OUTSIDE],
    ['unreadable', 503, FAILED],
  ] as const) {
    test(`no snow when the forest archive is ${name}`, async ({ page }) => {
      await page.route('**/forest-data/**', (route) => route.fulfill({ status }))
      await open(page, at(12))
      await expect(legend(page).getByRole('status')).toHaveText(said)
      expect(await brightness(page)).toBeLessThan(NO_SNOW)
    })
  }

  test('credits the forest, in the legend and on the map', async ({ page }) => {
    await open(page, at(12))
    await rested(page)
    await expect(legend(page)).toContainText('Forest: ESA WorldCover 2021.')
    await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText(
      '© ESA WorldCover project 2021',
    )
  })

  test('failed to load its own code', async ({ page }) => {
    await page.route('**/assets/winter-layer*.js', (route) => route.abort())
    await open(page, at(12))
    await expect(legend(page).getByRole('status')).toHaveText('Cannot draw the winter map.')
    expect(await brightness(page)).toBeLessThan(NO_SNOW)
  })
})

/** The read that fails, then works: the legend says so, nothing is white, and retry draws. */
async function failsAndRecovers(page: Page, restore: () => void) {
  await expect(legend(page).getByRole('status')).toHaveText(FAILED)
  await expect(legend(page).locator('.legend__loading')).toHaveText('Incomplete')
  restore()
  await retry(page).click()
  await expect(legend(page).getByRole('status')).not.toHaveText(FAILED)
  await rested(page)
}

test.describe('a tile that cannot be read', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'the reads are the same on a phone')
  })

  test('slope classes at z12: no snow there, and retry draws it', async ({ page }) => {
    await mockWinterDem(page, { zooms: [12] })
    // The class tile under the middle of the screen, by the range that it is read with.
    const from = await classTileOffset(12, 2055, 1510)
    let down = true
    await page.route('**/slope-data/*.pmtiles', (route) =>
      down && route.request().headers().range?.startsWith(`bytes=${from}-`)
        ? route.fulfill({ status: 503 })
        : route.continue(),
    )
    await open(page, at(12))
    await expect(legend(page).getByRole('status')).toHaveText(FAILED)
    expect(await brightness(page)).toBeLessThan(NO_SNOW)
    await failsAndRecovers(page, () => {
      down = false
    })
    await expect.poll(() => brightness(page)).toBeGreaterThan(NO_SNOW)
  })

  test('relief at z14: no snow there, and retry draws it', async ({ page }) => {
    const dem = await mockWinterDem(page, { zooms: [12, 13, 14], broken: [{ z: 14, row: 0 }] })
    await open(page, at(14))
    await failsAndRecovers(page, dem.restore)
    await expect.poll(() => brightness(page)).toBeGreaterThan(NO_SNOW)
  })

  test('a side neighbour at z14: the tile beside it is not drawn, and retry does', async ({
    page,
  }) => {
    // Two rows north of the middle: over the top of the screen, read only as a neighbour.
    const dem = await mockWinterDem(page, { zooms: [12, 13, 14], broken: [{ z: 14, row: -2 }] })
    await open(page, at(14))
    await failsAndRecovers(page, dem.restore)
  })
})

test('a face of 45 to 55 degrees shows rock and not snow at z12, z13 and z15', async ({
  page,
  isMobile,
}, info) => {
  test.skip(isMobile, 'the paint is the same on a phone')
  const shown: Record<string, number> = {}
  let down: (() => Promise<void>) | undefined
  for (const degrees of [30, 45.5, 55]) {
    await down?.()
    await mockWinterDem(page, { zooms: [12, 13, 15], relief: ridges(degrees) })
    down = () => page.context().unroute('https://download.mapterhorn.com/*.pmtiles')
    for (const zoom of [12, 13, 15]) {
      // A new page each time: the app keeps the relief that it has read.
      await page.goto('about:blank')
      await open(page, at(zoom))
      await rested(page)
      shown[`${degrees} z${zoom}`] = await brightness(page)
      await page.screenshot({ path: info.outputPath(`face-${degrees}-z${zoom}.png`) })
    }
  }
  console.info('brightness', JSON.stringify(shown))
  for (const zoom of [12, 13, 15]) {
    const snow = shown[`30 z${zoom}`] as number
    expect(snow, `30 z${zoom}`).toBeGreaterThan(150)
    for (const degrees of [45.5, 55]) {
      expect(shown[`${degrees} z${zoom}`], `${degrees} z${zoom}`).toBeLessThan(snow - 30)
    }
  }
})

test.describe('the edges of the drawing', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'the paint is the same on a phone')
  })

  for (const zoom of [9, 10]) {
    test(`tilted to the horizon at z${zoom}, with no error`, async ({ page }, info) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await mockWinterDem(page, { zooms: [9, 10] })
      await open(page, `${at(zoom)}/0/80`)
      await rested(page)
      await expect(legend(page).getByRole('status')).not.toHaveText(FAILED)
      await page.screenshot({ path: info.outputPath(`horizon-z${zoom}.png`) })
      expect(realErrors(errors)).toEqual([])
    })
  }

  // The sea is 0 in the elevation, and ground below it is taken for sea too.
  for (const [name, height] of [
    ['the sea', 0],
    ['ground below sea level', -25],
  ] as const) {
    test(`leaves ${name} clear`, async ({ page }) => {
      await mockWinterDem(page, { zooms: [12, 13], relief: () => height })
      await open(page, at(13))
      await rested(page)
      expect(await brightness(page)).toBeLessThan(NO_SNOW)
    })
  }
})

test('quick changes of view end in the last one, with no winter paint left', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await mockWinterDem(page, { zooms: [12, 13] })
  await open(page, at(13))
  for (const view of ['Slope', 'Winter', 'Relief', 'Winter', 'Slope'] as const) {
    await pickView(page, view)
  }
  const painted = () =>
    page.evaluate((id) => {
      const map = window.__ubacMap
      return [Boolean(map?.getSource(id)), Boolean(map?.getLayer(id))]
    }, SOURCE)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Slope')
  await expect.poll(painted).toEqual([false, false])
  await expect(legend(page)).toHaveCount(0)
  await pickView(page, 'Winter')
  await rested(page)
  expect(await painted()).toEqual([true, true])
  await expect(legend(page)).toHaveCount(1)
  expect(realErrors(errors)).toEqual([])
})

test('the point card gives the same figures in Relief and in Winter', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the figures are the same on a phone')
  await mockWinterDem(page, { zooms: [12, 13], relief: ridges(38) })
  const figures: string[] = []
  for (const view of ['relief', 'winter']) {
    await page.goto(`/?view=${view}&point=${LAT},${LNG}#${at(13)}`)
    await page.locator('[data-map-ready]').waitFor()
    const read = card(page).locator('.readout__figures')
    await expect(read).toContainText('°')
    figures.push(await read.innerText())
  }
  expect(figures[1]).toBe(figures[0])
})

test('has no word that says a place is safe', { tag: '@light-map' }, async ({ page }) => {
  await mockWinterDem(page, { zooms: [12, 13] })
  await open(page, at(13), `&point=${LAT},${LNG}`)
  await expect(card(page).locator('dd').first()).toBeVisible()
  for (const hash of [at(13), at(8), at(12, [2.5, 47])]) {
    await open(page, hash)
    await expect(legend(page)).toBeVisible()
    const said = await page.locator('body').evaluate((body) => body.textContent ?? '')
    expect(said).not.toMatch(FORBIDDEN)
  }
})

test('visual baseline of the winter map', async ({ page }) => {
  await mockWinterDem(page, { zooms: [11, 12, 13], relief: ridges(40) })
  await open(page, `${at(13)}/0/45`)
  await rested(page)
  await expect(page).toHaveScreenshot('winter.png')
})
