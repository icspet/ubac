import { risc } from '@ubac/design-tokens'
import { gradedColour } from '@ubac/map-engine/slope-class'
import { isMissingArchive, realErrors } from './known-errors'
import { mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

declare global {
  interface Window {
    __classLoaded?: string[]
  }
}

// The Aneto z13 tiles of the committed fixture archive (e2e/fixtures/slope).
const ANETO: [number, number] = [0.6563, 42.6314]
const CLASSES = [risc[30], risc[35], risc[40], risc[45]]

// Not the tokens: the archives hold the token colours, so only other colours prove the client swap.
const OTHER = { 30: '#00AA00', 35: '#0000CC', 40: '#00CCCC', 45: '#CC00CC' } as const

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))

/** Shows only the slope layer on a flat map, so the pixels are the class colours and nothing else. */
async function isolateSlope(page: Page, colours?: typeof OTHER) {
  // The test build reads this once when the protocols are registered (VITE_TEST_HOOKS).
  if (colours) await page.addInitScript((c) => (window.__ubacSlopeColours = c), colours)
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    map.setTerrain(null)
    for (const layer of map.getStyle().layers) {
      map.setLayoutProperty(layer.id, 'visibility', layer.id === 'slope' ? 'visible' : 'none')
    }
    window.__classLoaded = []
    map.on('sourcedata', (e) => {
      if (e.sourceId === 'ubac-slope' && e.tile?.state === 'loaded')
        window.__classLoaded?.push(`${e.tile.tileID.canonical.z}`)
    })
  })
}

async function view(page: Page, zoom: number, center = ANETO) {
  await page.evaluate(
    ([c, z]) => {
      const map = window.__ubacMap
      map?.jumpTo({ center: c, zoom: z, pitch: 0, bearing: 0 })
      map?.refreshTiles('ubac-slope')
    },
    [center, zoom] as const,
  )
  await page.waitForFunction(() => (window.__classLoaded?.length ?? 0) > 0, undefined, {
    timeout: 60_000,
  })
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        map?.once('idle', () => resolve())
        map?.triggerRepaint()
      }),
  )
}

/** Pixels of the map canvas that are exactly each token colour, read inside a render frame. */
async function countClassPixels(page: Page, colours: number[][]): Promise<number[]> {
  return page.evaluate(
    (wanted) =>
      new Promise<number[]>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.once('render', () => {
          const canvas = map.getCanvas()
          const copy = document.createElement('canvas')
          copy.width = canvas.width
          copy.height = canvas.height
          const ctx = copy.getContext('2d')
          if (!ctx) throw new Error('no 2d context')
          ctx.drawImage(canvas, 0, 0)
          const { data } = ctx.getImageData(0, 0, copy.width, copy.height)
          const counts = wanted.map(() => 0)
          for (let i = 0; i < data.length; i += 4) {
            wanted.forEach((c, k) => {
              if (
                data[i] === c[0] &&
                data[i + 1] === c[1] &&
                data[i + 2] === c[2] &&
                data[i + 3] === 255
              )
                counts[k] = (counts[k] ?? 0) + 1
            })
          }
          resolve(counts)
        })
        map.triggerRepaint()
      }),
    colours,
  )
}

/** The colour of the map at its centre. */
const centreColour = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.once('render', () => {
          const canvas = map.getCanvas()
          const copy = document.createElement('canvas')
          copy.width = copy.height = 1
          const ctx = copy.getContext('2d')
          if (!ctx) throw new Error('no 2d context')
          ctx.drawImage(canvas, -Math.floor(canvas.width / 2), -Math.floor(canvas.height / 2))
          resolve([...ctx.getImageData(0, 0, 1, 1).data])
        })
        map.triggerRepaint()
      }),
  )

// The legend reads Mapterhorn's coverage and attribution: a fixed answer keeps its size steady.
test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test.describe('slope colours from the tokens', () => {
  test('tiles are drawn with the risc token colours, from the swapped palette', async ({
    page,
  }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isMissingArchive(msg)) problems.push(msg.text())
    })
    await isolateSlope(page)
    await view(page, 14)
    const counts = await countClassPixels(page, CLASSES.map(rgb))
    // Aneto is steep enough to hold the first three classes in view; the fourth may be tiny.
    for (const count of counts.slice(0, 3)) expect(count).toBeGreaterThan(100)
    expect(realErrors(problems)).toEqual([])
  })

  test('the swap, not the archive, sets the colours: other colours replace the tokens', async ({
    page,
  }) => {
    await isolateSlope(page, OTHER)
    await view(page, 14)
    const other = await countClassPixels(page, Object.values(OTHER).map(rgb))
    for (const count of other.slice(0, 3)) expect(count).toBeGreaterThan(100)
    // The archive still holds the token colours; none of them may reach the screen.
    expect(await countClassPixels(page, CLASSES.map(rgb))).toEqual([0, 0, 0, 0])
  })

  for (const zoom of [15, 16]) {
    test(`all four classes are drawn in their exact token colour at z${zoom}`, async ({ page }) => {
      await isolateSlope(page)
      await view(page, zoom)
      const counts = await countClassPixels(page, CLASSES.map(rgb))
      for (const count of counts) expect(count).toBeGreaterThan(0)
    })
  }

  test('close up, the colour under a point is the one of the degrees on its card', async ({
    page,
  }) => {
    await mockSlopedDem(page)
    await isolateSlope(page)
    const card = page.getByRole('region', { name: 'Point readout' })
    // By the edges between 33, 38, 43 and 48 degrees, and far from them. All in the middle of a
    // painted pixel, a quarter of one of the elevation: the middle of the screen is between two of its own.
    const middle = 0.125
    for (const row of [
      200.25, 249.5, 250.5, 275.25, 299.75, 300.75, 325.25, 349.5, 350.5, 375.25,
    ]) {
      await page.keyboard.press('Escape')
      await expect(card).toHaveCount(0)
      await view(page, 16, at(row + middle, 200 + middle))
      await page.locator('canvas.maplibregl-canvas').press('Enter')
      const slope = card.locator('dd').nth(1)
      await expect(slope).toHaveText(/^\d+\.\d°$/)
      const degrees = Number((await slope.innerText()).replace('°', ''))
      const [colour, wanted] = [await centreColour(page), gradedColour(degrees)]
      // The card rounds to a tenth of a degree, and the colour follows the whole figure.
      for (const [i, value] of wanted.slice(0, 3).entries()) {
        expect(Math.abs((colour[i] ?? 0) - value), `row ${row}: ${degrees}°`).toBeLessThanOrEqual(3)
      }
    }
  })

  test('an open card reads again when the zoom changes what is painted', async ({ page }) => {
    await mockSlopedDem(page)
    await isolateSlope(page)
    // Between a pixel of 33 degrees and one of 38.
    const edge = at(249.875, 200.125)
    const slope = page.getByRole('region', { name: 'Point readout' }).locator('dd').nth(1)
    await view(page, 16, edge)
    await page.locator('canvas.maplibregl-canvas').press('Enter')
    await expect(slope).toHaveText(/^\d+\.\d°$/)
    const near = await slope.innerText()
    await view(page, 13, edge)
    await expect(slope).not.toHaveText(near)
    await view(page, 16, edge)
    await expect(slope).toHaveText(near)
  })

  test('where the classes stand in, the card reads their pixel', async ({ page }) => {
    // The tile to the north cannot be read, and only the first rows need it.
    await mockSlopedDem(page, {
      brokenNorth: true,
      bands: [
        [60, 34],
        [512, 44],
      ],
    })
    await isolateSlope(page)
    // In a pixel under 40 degrees, by one over it: interpolated, it would be over 40 here.
    await view(page, 16, at(59.875, 200.125))
    await page.locator('canvas.maplibregl-canvas').press('Enter')
    const slope = page.getByRole('region', { name: 'Point readout' }).locator('dd').nth(1)
    await expect(slope).toHaveText(/^39\.\d°$/)
  })

  test('close up, the classes are painted when the elevation cannot be read', async ({ page }) => {
    await page.route('https://download.mapterhorn.com/*.pmtiles', (route) =>
      route.fulfill({ status: 503 }),
    )
    await isolateSlope(page)
    await view(page, 15)
    const counts = await countClassPixels(page, CLASSES.map(rgb))
    // Whole classes and not gradients: much of the picture is exactly one of the four.
    for (const count of counts.slice(0, 3)) expect(count).toBeGreaterThan(5000)
  })

  for (const zoom of [14, 15, 16]) {
    test(`slope classes at z${zoom} match the visual baseline`, async ({ page }) => {
      await isolateSlope(page)
      await view(page, zoom)
      // Controls sit over the canvas and are not part of this baseline.
      await page.evaluate(() => {
        const canvas = document.querySelector('canvas.maplibregl-canvas')
        for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
          if (!el.contains(canvas) && !canvas?.contains(el)) el.style.visibility = 'hidden'
        }
      })
      await expect(page.locator('canvas.maplibregl-canvas')).toHaveScreenshot(
        `classes-z${zoom}.png`,
        // Tight on purpose: the default 1% of a 1440 x 900 canvas would hide a recoloured class.
        { maxDiffPixels: 100 },
      )
    })
  }
})
