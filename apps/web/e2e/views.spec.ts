import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { PMTiles } from 'pmtiles'
import {
  ELEVATION_BANDS,
  elevationBand,
} from '../../../packages/map-engine/src/layers/elevation-layer'
import { pickView, viewList, viewPicker } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, grown, inSheet, LEGEND, LINE, type Page, switcher, test } from './test'

test.use({ map: 'real' })

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))

const visibility = (page: Page) =>
  page.evaluate(() => ({
    slope: window.__ubacMap?.getLayoutProperty('slope', 'visibility'),
    elevation: window.__ubacMap?.getLayoutProperty('elevation', 'visibility'),
  }))

const legend = (page: Page, name: 'Relief' | 'Slope' | 'Elevation') =>
  page.getByRole('region', { name: `${name} legend` })

async function open(page: Page, hash = '') {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

/** The credit is empty until its sources load, and folds a few seconds after the map does. */
async function creditFolded(page: Page, source: string) {
  const text = page.locator('.maplibregl-ctrl-attrib-inner')
  await expect(text).toContainText(source, { timeout: 30_000 })
  await expect(text).toBeHidden({ timeout: 30_000 })
}

test.describe('view picker', { tag: '@light-map' }, () => {
  test('lists the views, says which is on, and swaps one for another', async ({ page }) => {
    await open(page)
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
    await expect(viewList(page)).toBeHidden()
    await viewPicker(page).click()
    await expect(viewList(page).getByRole('button')).toHaveText([
      'Relief',
      'Slope',
      'Elevation',
      'Avalanche',
      'Winter',
      'Stations',
      'Aerial',
      'Sun',
      'Filter',
    ])
    await expect(viewList(page).getByRole('button', { name: 'Relief' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await grown(page.locator('.view-picker__list'))
    for (const button of await viewList(page).getByRole('button').all()) {
      // 47.99998 has been read for a 48 px button.
      expect((await button.boundingBox())?.height).toBeGreaterThan(47.99)
    }
    expect((await viewPicker(page).boundingBox())?.height).toBeGreaterThan(47.99)

    await viewList(page).getByRole('button', { name: 'Slope' }).click()
    await expect(viewList(page)).toBeHidden()
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Slope')
    await expect(legend(page, 'Slope')).toBeVisible()
    expect(await visibility(page)).toEqual({ slope: 'visible', elevation: 'none' })

    await pickView(page, 'Elevation')
    await expect(legend(page, 'Elevation')).toBeVisible()
    await expect(legend(page, 'Slope')).toHaveCount(0)
    expect(await visibility(page)).toEqual({ slope: 'none', elevation: 'visible' })

    await pickView(page, 'Relief')
    await expect(legend(page, 'Relief')).toBeVisible()
    await expect(legend(page, 'Elevation')).toHaveCount(0)
    expect(await visibility(page)).toEqual({ slope: 'none', elevation: 'none' })
  })

  test('fits the top row on a 390 px and a 360 px phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout')
    for (const width of [390, 360]) {
      await page.setViewportSize({ width, height: 780 })
      await open(page)
      // One of the longest names.
      await pickView(page, 'Elevation')
      await expect(page.getByRole('button', { name: 'Search' })).toBeInViewport({ ratio: 1 })
    }
  })

  test('keeps every view on screen on a phone held sideways', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout')
    for (const [width, height] of [
      [750, 342],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height })
      await open(page)
      await viewPicker(page).click()
      for (const option of await viewList(page).locator('button').all()) {
        await expect(option).toBeInViewport({ ratio: 1 })
      }
    }
  })

  test('works from the keyboard, and Escape or a click outside closes it', async ({ page }) => {
    await open(page)
    await viewPicker(page).focus()
    await page.keyboard.press('Enter')
    // Focus lands on the view that is on.
    await expect(viewList(page).getByRole('button', { name: 'Relief' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Elevation')
    await expect(viewPicker(page)).toBeFocused()
    await expect(viewList(page)).toBeHidden()

    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(viewList(page)).toBeHidden()
    await expect(viewPicker(page)).toBeFocused()

    await viewPicker(page).click()
    await page.mouse.click(10, 300)
    await expect(viewList(page)).toBeHidden()
  })

  test('keeps the view across a reload', async ({ page }) => {
    await open(page)
    await pickView(page, 'Elevation')
    await page.reload()
    await page.locator('[data-map-ready]').waitFor()
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Elevation')
    await expect(legend(page, 'Elevation')).toBeVisible()
    expect(await visibility(page)).toEqual({ slope: 'none', elevation: 'visible' })
  })

  test('keeps slope on for someone who had it saved', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('ubac:layer:slope', '1'))
    await open(page)
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Slope')
    expect(await visibility(page)).toEqual({ slope: 'visible', elevation: 'none' })
  })

  test('opens in Relief with no error when storage is blocked', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get: () => {
          throw new DOMException('blocked', 'SecurityError')
        },
      })
    })
    await open(page)
    await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
    await pickView(page, 'Elevation')
    await expect(legend(page, 'Elevation')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('axe finds nothing with the list open in the elevation view', async ({ page }) => {
    await open(page)
    await pickView(page, 'Elevation')
    await viewPicker(page).click()
    // The compass keeps its letters out of its name on purpose, as the other axe checks allow.
    const { violations } = await new AxeBuilder({ page })
      .exclude('.maplibregl-map')
      .exclude('.compass')
      .analyze()
    expect(violations).toEqual([])
  })

  test('list matches the visual baseline', async ({ page }) => {
    await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) => route.abort())
    await open(page)
    await creditFolded(page, 'OpenStreetMap')
    await viewPicker(page).click()
    await expect(page).toHaveScreenshot('view-list.png', { stylePath: screenshotCss })
  })
})

test.describe('elevation view', () => {
  test('says what each colour is and where the data comes from', async ({ page }) => {
    await open(page)
    await pickView(page, 'Elevation')
    const rows = legend(page, 'Elevation').getByRole('listitem')
    await expect(rows).toHaveText(ELEVATION_BANDS.map((b) => b.label).reverse())
    await expect(legend(page, 'Elevation')).toContainText('Elevation data: Mapterhorn.')
    // Apart from the relief sentence, which is about the shading (next test).
    const own = (await legend(page, 'Elevation').innerText()).replace(
      'Shading shows relief, not snow or aspect.',
      '',
    )
    expect(own).not.toMatch(/snow|safe|condition/i)
  })

  // The high bands are close to white, so the sentence of the relief legend is one tap away.
  test('says the shading is relief behind its "i", in the words of the relief legend', async ({
    page,
    isMobile,
  }) => {
    await open(page)
    const relief = legend(page, 'Relief')
    const note = await (isMobile ? relief.locator('.legend__note') : relief).first().innerText()
    await pickView(page, 'Elevation')
    // A phone has no "i": the sheet says it at its low height.
    if (!isMobile) {
      await legend(page, 'Elevation').getByRole('button', { name: 'Elevation details' }).click()
    }
    await expect(legend(page, 'Elevation').getByText(note, { exact: true })).toBeVisible()
  })

  for (const { width, height, views, line } of [
    // Phones held sideways, under and over 720 px wide (750x342 is an iPhone 13, #233), and an
    // upright one with a GPX line open.
    { width: 750, height: 342, views: ['Relief', 'Slope', 'Elevation'], line: false },
    { width: 721, height: 342, views: ['Relief', 'Slope', 'Elevation'], line: false },
    { width: 667, height: 375, views: ['Elevation'], line: false },
    { width: 568, height: 320, views: ['Elevation'], line: false },
    { width: 390, height: 844, views: ['Elevation'], line: true },
  ] as const) {
    test(`no control covers another at ${width}x${height}`, { tag: '@light-map' }, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'phone layout')
      await page.setViewportSize({ width, height })
      await open(page)
      if (line) {
        await page.locator('input[type=file]').setInputFiles({
          name: 'line.gpx',
          mimeType: 'application/gpx+xml',
          buffer: Buffer.from(
            '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.63" lon="0.65"/>' +
              '<trkpt lat="42.64" lon="0.66"/></trkseg></trk></gpx>',
          ),
        })
        await expect(page.locator(LINE)).toBeVisible()
      }
      for (const view of views) {
        await pickView(page, view)
        // Of the sheet of a phone, what is on screen at its low height.
        const box = page.locator(':is(.legend, .view-sheet:not([hidden]) .view-sheet__peek)')
        await expect(box).toBeInViewport({ ratio: 1 })
        const controls = [
          '.view-picker__button',
          '.open-track',
          width > 720 ? '.search__field' : '.search__open',
          '.compass',
          ...switcher(width),
          '.maplibregl-ctrl-attrib',
          LEGEND,
          ...(line && !inSheet(page) ? ['.track-panel'] : []),
        ]
        const boxes = await Promise.all(
          controls.map(async (selector) => {
            const found = await page.locator(selector).boundingBox()
            if (!found) throw new Error(`${selector} is not on screen`)
            return { selector, ...found }
          }),
        )
        for (const [i, a] of boxes.entries()) {
          for (const b of boxes.slice(i + 1)) {
            const covered =
              a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height
            expect(covered, `${view}: ${JSON.stringify([a, b])}`).toBe(false)
          }
        }
        if (view !== 'Elevation') continue
        // Every label on one line.
        for (const row of await box.getByRole('listitem').all()) {
          // A row of the strip of a sheet has its swatch over its label.
          const sheet = width <= 720 && height > 500
          expect((await row.boundingBox())?.height).toBeLessThan(sheet ? 36 : 26)
        }
        // Short of room under the compass: keep a few pixels, as fonts measure apart by machine.
        if (height < 500) {
          const mine = boxes.find((b) => b.selector === LEGEND)
          const compass = boxes.find((b) => b.selector === '.compass')
          expect((mine?.y ?? 0) - ((compass?.y ?? 0) + (compass?.height ?? 0))).toBeGreaterThan(4)
        }
      }
    })
  }

  test('changing view asks for no relief it already has (SC-002)', async ({ page }) => {
    await mockDem(page)
    const asked: string[] = []
    page.on('request', (request) => {
      if (request.url().endsWith('planet.pmtiles')) asked.push(request.headers().range ?? '')
    })
    await open(page, '#10/42.6314/0.6564/0/0')
    const settled = () =>
      page.waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 60_000 })
    await settled()
    const before = asked.length
    expect(before).toBeGreaterThan(0)
    for (const view of ['Elevation', 'Slope', 'Elevation', 'Relief'] as const) {
      await pickView(page, view)
      await settled()
    }
    expect(asked.length).toBe(before)
  })

  // SC-001: the colour painted at a point is the band of the elevation there. The elevation is
  // decoded here from the fixture's own bytes, so it does not come from the layer under test.
  test('paints each of 20 points in the band of its elevation (SC-001)', async ({ page }) => {
    await mockDem(page)
    await open(page, '#10/42.6314/0.6564/0/0')
    await pickView(page, 'Elevation')
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      map.setTerrain(null)
      for (const { id } of map.getStyle().layers) {
        if (id !== 'elevation') map.setLayoutProperty(id, 'visibility', 'none')
      }
    })
    await page.addStyleTag({
      // The credit shows itself inside a hidden container.
      content: '.map ~ * { visibility: hidden } .maplibregl-control-container { display: none }',
    })
    await page.waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 60_000 })

    const bytes = readFileSync(new URL('./fixtures/dem/aneto-z10.pmtiles', import.meta.url))
    const archive = new PMTiles({
      getKey: () => 'fixture',
      getBytes: async (offset, length) => ({
        data: new Uint8Array(bytes.subarray(offset, offset + length)).buffer,
      }),
    })
    const tiles: Record<string, string> = {}
    for (const x of [513, 514]) {
      for (const y of [377, 378]) {
        const tile = await archive.getZxy(10, x, y)
        if (!tile) throw new Error(`no tile ${x}/${y} in the fixture`)
        tiles[`${x}/${y}`] = Buffer.from(tile.data).toString('base64')
      }
    }

    // 20 points on a grid around the middle of the screen, with their pixel and map position.
    const size = page.viewportSize() ?? { width: 0, height: 0 }
    const pixels = [0.3, 0.4, 0.5, 0.6, 0.7].flatMap((x) =>
      [0.35, 0.45, 0.55, 0.65].map(
        (y) => [Math.round(size.width * x), Math.round(size.height * y)] as const,
      ),
    )
    const png = (await page.screenshot({ scale: 'css' })).toString('base64')
    const samples = await page.evaluate(
      async ({ png, pixels, tiles }) => {
        const read = async (src: string) => {
          const blob = await (await fetch(src)).blob()
          const image = await createImageBitmap(blob, { colorSpaceConversion: 'none' })
          const canvas = new OffscreenCanvas(image.width, image.height)
          const context = canvas.getContext('2d')
          if (!context) throw new Error('no 2d context')
          context.drawImage(image, 0, 0)
          return context
        }
        const shot = await read(`data:image/png;base64,${png}`)
        const decoded: Record<string, OffscreenCanvasRenderingContext2D> = {}
        for (const [key, data] of Object.entries(tiles)) {
          decoded[key] = await read(`data:image/webp;base64,${data}`)
        }
        const n = 2 ** 10
        return pixels.map(([px, py]) => {
          const { lng, lat } = window.__ubacMap?.unproject([px, py]) ?? { lng: 0, lat: 0 }
          const x = ((lng + 180) / 360) * n
          const rad = (lat * Math.PI) / 180
          const y = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n
          const tile = decoded[`${Math.floor(x)}/${Math.floor(y)}`]
          if (!tile) throw new Error(`point outside the fixture: ${lng},${lat}`)
          // Between the four nearest pixel centres, as the map reads the relief.
          const u = Math.min(510, Math.max(0, (x % 1) * 512 - 0.5))
          const v = Math.min(510, Math.max(0, (y % 1) * 512 - 0.5))
          const data = tile.getImageData(Math.floor(u), Math.floor(v), 2, 2).data
          const [e00 = 0, e10 = 0, e01 = 0, e11 = 0] = [0, 4, 8, 12].map(
            (i) => (data[i] ?? 0) * 256 + (data[i + 1] ?? 0) + (data[i + 2] ?? 0) / 256 - 32768,
          )
          const fx = u % 1
          const fy = v % 1
          const top = e00 + (e10 - e00) * fx
          const elevation = top + (e01 + (e11 - e01) * fx - top) * fy
          return {
            elevation,
            painted: [...shot.getImageData(px, py, 1, 1).data.slice(0, 3)],
          }
        })
      },
      { png, pixels, tiles },
    )

    const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
    // The band whose colour is nearest to the pixel. The closest two bands are 37 apart, and the
    // renderer is a few units off a token.
    const bandPainted = (pixel: number[]) =>
      ELEVATION_BANDS.map((band) => ({
        from: band.from,
        off: Math.hypot(...rgb(band.colour).map((v, i) => v - (pixel[i] ?? 0))),
      })).toSorted((a, b) => a.off - b.off)[0]
    expect(samples).toHaveLength(20)
    for (const { elevation, painted } of samples) {
      const nearest = bandPainted(painted)
      // Within 30 m of a boundary, either side of it counts.
      const allowed = [-30, 0, 30].map((d) => elevationBand(elevation + d).from)
      const label = `${Math.round(elevation)} m painted rgb(${painted})`
      expect(nearest?.off, label).toBeLessThan(12)
      expect(allowed, label).toContain(nearest?.from)
    }
    // Not one flat colour: the points span several bands.
    expect(new Set(samples.map((s) => elevationBand(s.elevation).from)).size).toBeGreaterThan(2)
  })

  test('legend matches the visual baseline', async ({ page }) => {
    await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) => route.abort())
    await open(page)
    await pickView(page, 'Elevation')
    await expect(page).toHaveScreenshot('elevation-legend.png', { stylePath: screenshotCss })
  })

  test('terrain matches the visual baseline', async ({ page }) => {
    await mockDem(page)
    await page.addInitScript(() => window.localStorage.setItem('ubac:view', 'elevation'))
    await open(page, '#12/42.6314/0.6564/0/45')
    await page.waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 60_000 })
    // The credit folds a few seconds after the map loads: picture the lasting state.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
    await expect(page).toHaveScreenshot('elevation-terrain.png')
  })
})
