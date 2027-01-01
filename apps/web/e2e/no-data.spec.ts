import { readFileSync } from 'node:fs'
import { PMTiles } from 'pmtiles'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { drawnLink } from './drawn-link'
import { showGrey } from './grey'
import { pickView } from './map-views'
import { mockMapterhorn, serveRanges, tileCentre } from './mapterhorn-mock'
import { expect, frameDrawn, inSheet, keepPicture, type Page, showCharts, test } from './test'
import { mockWinterDem, ridges } from './winter-mock'

/** Ground with no data, and ground that could not be read, are grey (spec 021). */
test.use({ map: 'real' })

// The slope fixture holds the z13 tiles 4109 to 4111 of row 3021.
const [LNG] = tileCentre({ z: 13, x: 4110, y: 3021 })
const EDGE = (Math.atan(Math.sinh(Math.PI * (1 - (2 * 3021) / 2 ** 13))) * 180) / Math.PI
const INSIDE = tileCentre({ z: 13, x: 4110, y: 3021 })
const NOWHERE: [number, number] = [6.8694, 45.9237]
/** Screen pixels to each side of the edge. A z13 tile is 64 px wide at z10. */
const APART = 14

const SLOPE_DATA = '**/slope-data/**'
const NO_DATA = 'No slope data in places'
const NONE = 'No slope data here yet'

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
  // Flat ground: what is under 30 degrees paints nothing, as the ground with no data did.
  await mockWinterDem(page, { zooms: [8, 9, 10, 11, 12, 13, 14, 15], relief: ridges(0) })
})

async function open(
  page: Page,
  view: string,
  zoom: number,
  [lng, lat]: [number, number],
  query = '',
) {
  await page.goto(`/?view=${view}${query}#${zoom}/${lat}/${lng}`)
  await page.locator('[data-map-ready]').waitFor()
}

async function rested(page: Page) {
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

/** The colour of the screen at each point, as red, green and blue. */
async function colours(page: Page, points: [number, number][]): Promise<number[][]> {
  const png = (await page.screenshot({ scale: 'css' })).toString('base64')
  return page.evaluate(
    async ([base64, points]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      const canvas = new OffscreenCanvas(image.width, image.height)
      const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D
      context.drawImage(image, 0, 0)
      return points.map(([x, y]) => [...context.getImageData(x, y, 1, 1).data.slice(0, 3)])
    },
    [png, points] as const,
  )
}

/** How much lighter the grey makes each point: 0 where there is none. */
async function greyAt(page: Page, points: [number, number][]): Promise<number[]> {
  await rested(page)
  const seen = await colours(page, points)
  await showGrey(page, false)
  await rested(page)
  const without = await colours(page, points)
  await showGrey(page, true)
  const light = ([r = 0, g = 0, b = 0]: number[]) => (r + g + b) / 3
  return seen.map((colour, i) => Math.round(light(colour) - light(without[i] as number[])))
}

const screenOf = (page: Page, lngLat: [number, number]) =>
  page.evaluate((at) => {
    const point = window.__ubacMap?.project(at)
    return [Math.round(point?.x ?? 0), Math.round(point?.y ?? 0)] as [number, number]
  }, lngLat)

/** Grey lightens the dark ground by far more than this; noise of two pictures by less. */
const GREY = 25

/**
 * An archive as the real ones are built, which the fixture's coarse tiles are not: they were copied
 * whole. It has the z13 tiles of row 3021 and every tile over them, all of them ground under 30
 * degrees, so the parts with no z13 tile are as clear as the rest.
 */
async function gentleRow(): Promise<Uint8Array> {
  const bytes = readFileSync(new URL('./fixtures/slope/slope-6-32-23.pmtiles', import.meta.url))
  const fixture = new PMTiles({
    getKey: () => 'fixture',
    getBytes: async (offset, length) => ({
      data: new Uint8Array(bytes.subarray(offset, offset + length)).buffer,
    }),
  })
  // Tarbes, all class 0.
  const flat = await fixture.getZxy(13, 4097, 3002)
  if (!flat) throw new Error('No flat tile in the slope fixture')
  const data = new Uint8Array(flat.data)
  const tiles = new Map<string, { z: number; x: number; y: number; data: Uint8Array }>()
  for (let column = 4096; column < 4128; column++) {
    for (let z = 8; z <= 13; z++) {
      const [x, y] = [column >> (13 - z), 3021 >> (13 - z)]
      tiles.set(`${z}/${x}/${y}`, { z, x, y, data })
    }
  }
  return writePmtiles([...tiles.values()])
}

/** Far out the filter's gap would look like a match where it asks nothing of the slope. */
const PAINTED = [
  { view: 'slope', said: NO_DATA },
  { view: 'filter', said: NO_DATA, query: '&slope=any&elevation=1000-' },
  { view: 'winter', said: 'Not drawn where slope or forest data is missing.' },
]

test.describe('partial coverage @computer-size', () => {
  for (const { view, said, query } of PAINTED) {
    for (const zoom of [10, 12, 14]) {
      test(`${view} at z${zoom}: grey north of the edge of the data, and not south of it`, async ({
        page,
      }) => {
        const archive = await gentleRow()
        await page.route(SLOPE_DATA, (route) => serveRanges(route, archive))
        await open(page, view, zoom, [LNG, EDGE], query)
        await expect(page.getByText(said)).toBeVisible()
        const [x, y] = await screenOf(page, [LNG, EDGE])
        await expect
          .poll(async () => {
            const [north = 0, south = 0] = await greyAt(page, [
              [x, y - APART],
              [x, y + APART],
            ])
            return [north > GREY, Math.abs(south) <= 3]
          })
          .toEqual([true, true])
        await keepPicture(page, `${view}-z${zoom}`)
      })
    }
  }

  test('all is grey outside the region, and the grey is under the colours', async ({ page }) => {
    await open(page, 'slope', 12, NOWHERE)
    await expect(page.getByText(NONE)).toBeVisible()
    await expect.poll(async () => (await greyAt(page, [[720, 450]]))[0]).toBeGreaterThan(GREY)
    const order = await page.evaluate(() => window.__ubacMap?.getLayersOrder() ?? [])
    expect(order.indexOf('ubac-unknown')).toBeLessThan(order.indexOf('slope'))
    expect(order.indexOf('ubac-unknown')).toBeGreaterThan(order.indexOf('hillshade'))

    // Too far out nothing is painted, and nothing is marked.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 9 }))
    await expect(page.getByText('Zoom in to see slope')).toBeVisible()
    await expect.poll(async () => (await greyAt(page, [[720, 450]]))[0]).toBe(0)

    // No view keeps the grey of another.
    await pickView(page, 'Relief')
    await expect
      .poll(() => page.evaluate(() => Boolean(window.__ubacMap?.getLayer('ubac-unknown'))))
      .toBe(false)
  })
})

/** While `down`, fails the reads that match, all but the head of an archive unless `index`. */
async function cut(page: Page, url: string, index = false) {
  const line = { down: true, failed: 0 }
  await page.route(url, (route) => {
    const head = route.request().headers().range?.startsWith('bytes=0-')
    if (!line.down || (head && !index)) return route.fallback()
    line.failed++
    return route.abort()
  })
  return line
}

const online = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('online')))

const FAILING = [
  { view: 'slope', zoom: 15, url: SLOPE_DATA, said: 'Colours incomplete' },
  { view: 'filter', zoom: 12, url: SLOPE_DATA, said: 'Part of the filter could not load' },
  { view: 'winter', zoom: 12, url: SLOPE_DATA, said: 'Part of the winter map did not load.' },
]

test.describe('a failed read @computer-size', () => {
  for (const { view, zoom, url, said } of FAILING) {
    test(`${view}: grey, said as not loaded, and gone when the data arrives`, async ({ page }) => {
      const line = await cut(page, url)
      await open(page, view, zoom, INSIDE)
      await expect(page.getByText(said)).toBeVisible()
      await expect(page.getByText(NONE)).toHaveCount(0)
      const centre = await screenOf(page, INSIDE)
      await expect.poll(async () => (await greyAt(page, [centre]))[0]).toBeGreaterThan(GREY)
      await keepPicture(page, `failed-${view}`)

      line.down = false
      await online(page)
      await expect(page.getByText(said)).toHaveCount(0)
      await expect.poll(async () => (await greyAt(page, [centre]))[0]).toBe(0)
    })
  }

  test('slope: an index that cannot be read is grey, not an area with no data', async ({
    page,
  }) => {
    const line = await cut(page, SLOPE_DATA, true)
    await open(page, 'slope', 12, INSIDE)
    await expect(page.getByText('Colours incomplete')).toBeVisible()
    await expect.poll(async () => (await greyAt(page, [[720, 450]]))[0]).toBeGreaterThan(GREY)
    await expect(page.getByText(NONE)).toHaveCount(0)
    await expect(page.getByText(NO_DATA)).toHaveCount(0)
    expect(line.failed).toBeGreaterThan(0)

    line.down = false
    await online(page)
    await expect(page.getByText('Colours incomplete')).toHaveCount(0)
    await expect.poll(async () => (await greyAt(page, [[720, 450]]))[0]).toBe(0)
  })
})

const LEGENDS = [
  ['slope', 'Slope legend', 'No data'],
  ['winter', 'Winter legend', 'No data'],
  ['filter', 'Filter terrain', 'No data'],
  ['sun', 'Sun legend', 'Not computed'],
] as const

test.describe('legends @light-map', () => {
  for (const [view, name, word] of LEGENDS) {
    test(`${view}: the legend names the grey`, async ({ page }) => {
      await open(page, view, 12, INSIDE)
      const region = page.getByRole('region', { name: view === 'filter' ? 'Terrain filter' : name })
      await expect(region.getByText(word, { exact: true })).toBeVisible()
    })
  }

  test('a phone with a line open still says what the grey is @phone-size', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await page.goto(drawnLink())
    await page.locator('[data-map-ready]').waitFor()
    await pickView(page, 'Slope')
    await page.evaluate((c) => window.__ubacMap?.jumpTo({ center: c, zoom: 12 }), NOWHERE)
    await expect(page.getByRole('region', { name: 'Open track' })).toBeVisible()
    // In the sheet of the view, under the panel of the line.
    const legend = page.getByRole('region', { name: 'Slope legend' })
    for (const words of ['No slope data here yet', 'No data']) {
      const said = legend.getByText(words, { exact: true })
      await expect(said).toBeInViewport({ ratio: 1 })
      await said.click({ trial: true })
    }
    await keepPicture(page, 'line-390x664')
  })

  // In the legend or in the panel of the line, beside words that say it, and with nothing over it.
  for (const [width, height] of [
    [390, 844],
    [390, 664],
    [360, 740],
    [320, 568],
    [844, 390],
    [568, 320],
  ] as const) {
    for (const [line, view, failed] of [
      ['', 'Slope', false],
      [' with a line', 'Slope', false],
      [' with a line', 'Slope', true],
      [' with its charts', 'Slope', false],
      [' with its charts', 'Slope', true],
      [' with its charts', 'Winter', false],
    ] as const) {
      const why = failed ? ', not loaded' : ''
      test(`the grey of ${view}${why} is named at ${width}x${height}${line} @phone-size`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height })
        if (failed) await page.route(SLOPE_DATA, (route) => route.fulfill({ status: 503 }))
        if (line) {
          await page.goto(drawnLink())
          await page.locator('[data-map-ready]').waitFor()
          await pickView(page, view)
          if (line.includes('charts')) await showCharts(page)
          else if (!inSheet(page)) {
            const charts = page.getByRole('button', { name: /^Charts( and trim)?$/ })
            if ((await charts.getAttribute('aria-expanded')) === 'true') await charts.click()
          }
          await page.evaluate((c) => window.__ubacMap?.jumpTo({ center: c, zoom: 12 }), NOWHERE)
        } else await open(page, 'slope', 12, NOWHERE)
        const named = () =>
          page
            .locator(':is(.unknown-key, .legend__status, .grey-key) .legend__swatch')
            .evaluateAll((swatches) =>
              swatches
                .filter((swatch) => {
                  const box = swatch.getBoundingClientRect()
                  const top = document.elementFromPoint(
                    box.x + box.width / 2,
                    box.y + box.height / 2,
                  )
                  return box.width > 0 && top === swatch
                })
                .map((swatch) => swatch.parentElement?.textContent),
            )
        await expect.poll(async () => (await named()).length).toBeGreaterThan(0)
        await keepPicture(page, 'named')
        for (const words of await named()) expect(words).toMatch(/no data|no slope|did not load/i)
      })
    }
  }
})
