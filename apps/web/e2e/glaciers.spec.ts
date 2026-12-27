import type { Page } from '@playwright/test'
import { tileOf } from '../../../packages/basemap-build/src/fixture'
import { encodePolygons } from '../../../packages/map-engine/src/fixtures/encode-tile'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { pickView, VIEWS } from './map-views'
import { serveRanges } from './mapterhorn-mock'
import { expect, frameDrawn, test } from './test'

test.use({ map: 'light' })

const NOTE =
  'Glacier: crevasses possible anywhere. Outline from OpenStreetMap, may be out of date.'
/** However it goes on: an absent line must not pass for a reworded one. */
const ANY_NOTE = /^Glacier:/
/** North of Aneto. [lng, lat]. */
const ON_ICE: [number, number] = [0.6495, 42.6385]
/** The invented outline: the committed fixture was built before the archives had glacier areas. */
const OUTLINE = { west: 0.6445, east: 0.6545, south: 42.6355, north: 42.6415 }
/** East of the outline and still in sight. */
const OFF_ICE: [number, number] = [0.6575, 42.6385]

/** The outline cut to each tile it touches, at the zooms the map and the card read. */
function glacierTiles() {
  return [11, 12, 13, 14].flatMap((z) => {
    const n = 2 ** z
    const px = (lng: number) => ((lng + 180) / 360) * n
    const py = (lat: number) =>
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n
    const min = tileOf(OUTLINE.north, OUTLINE.west, z)
    const max = tileOf(OUTLINE.south, OUTLINE.east, z)
    const tiles = []
    for (let x = min.x; x <= max.x; x++) {
      for (let y = min.y; y <= max.y; y++) {
        const cut = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 4096)
        const [w, e] = [cut(px(OUTLINE.west) - x), cut(px(OUTLINE.east) - x)]
        const [t, b] = [cut(py(OUTLINE.north) - y), cut(py(OUTLINE.south) - y)]
        const ring: [number, number][] = [
          [w, t],
          [e, t],
          [e, b],
          [w, b],
        ]
        tiles.push({
          z,
          x,
          y,
          data: encodePolygons('glacier_area', [{ tags: {}, parts: [ring] }]),
        })
      }
    }
    return tiles
  })
}

async function mockGlacier(page: Page) {
  const archive = writePmtiles(glacierTiles(), { tileType: 'mvt' })
  await page.route('**/basemap-data/ubac-muntanya-pyrenees.pmtiles', (route) =>
    serveRanges(route, archive),
  )
}

async function open(page: Page, zoom: number, [lng, lat] = ON_ICE, query = '') {
  await page.goto(`/${query}#${zoom}/${lat}/${lng}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** Once the map rests, which is when the legend looks at what is on it. */
async function rested(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__ubacMap?.once('idle', () => resolve())
        window.__ubacMap?.triggerRepaint()
      }),
  )
  await frameDrawn(page)
}

const opacity = (page: Page) =>
  page.evaluate(() =>
    window.__ubacMap?.getPaintProperty('mountain-glacier-area-pyrenees', 'fill-opacity'),
  )

/** The point readout, pinned on a place by the link. */
const pinned = ([lng, lat]: [number, number]) => `?point=${lat},${lng}`

const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })

test.describe('glacier surfaces (#146)', () => {
  test('says the warning in every view, and hatches where no data colour would change', async ({
    page,
  }) => {
    await mockGlacier(page)
    await open(page, 13.3)
    await expect(page.getByText(NOTE)).toBeVisible()
    for (const view of VIEWS) {
      await pickView(page, view)
      await expect(page.getByText(NOTE), view).toBeVisible()
      const hatched = ['Relief', 'Slope', 'Sun'].includes(view)
      await expect.poll(() => opacity(page), view).toBe(hatched ? 1 : 0)
      await expect(page.locator('.glacier-note__swatch'), view).toHaveCount(hatched ? 1 : 0)
    }
  })

  test('says nothing from far away, where no outline is drawn', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 10.5)
    await rested(page)
    await expect(page.getByText('Shading shows relief')).toBeVisible()
    await expect(page.getByText(ANY_NOTE)).toBeHidden()
  })

  test('warns in the card of a point on a glacier, at any zoom', async ({ page }) => {
    await mockGlacier(page)
    for (const zoom of [13.3, 9]) {
      await page.goto('about:blank')
      await open(page, zoom, ON_ICE, pinned(ON_ICE))
      await expect(card(page).getByText(NOTE), `z${zoom}`).toBeVisible()
    }
  })

  test('says nothing in the card of a point beside it', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 13.3, ON_ICE, pinned(OFF_ICE))
    await expect(card(page).getByText('Copy')).toBeVisible()
    await rested(page)
    await expect(card(page).getByText(ANY_NOTE)).toBeHidden()
  })

  test('has no layer, no line and no error over an archive without glacier areas', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, 13.3, ON_ICE, pinned(ON_ICE))
    await expect(card(page).getByText('Copy')).toBeVisible()
    await rested(page)
    await expect(page.getByText(ANY_NOTE)).toBeHidden()
    expect(errors.filter((e) => /glacier/i.test(e))).toEqual([])
  })

  test('draws the glacier as in the visual baseline', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 13.3)
    await expect(page.getByText(NOTE)).toBeVisible()
    // The credit folds a few seconds after the map loads: look at the lasting state.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
    await expect(page).toHaveScreenshot('glacier-relief.png', { maxDiffPixels: 400 })
  })
})
