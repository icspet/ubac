import type { Locator, Page } from '@playwright/test'
import { tileOf } from '../../../packages/basemap-build/src/fixture'
import { encodePolygons } from '../../../packages/map-engine/src/fixtures/encode-tile'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { mockBulletin, REGIONS, tapRegion } from './bulletin-mock'
import { pickView, VIEWS } from './map-views'
import { ON_ICE, serveRanges } from './mapterhorn-mock'
import { expect, frameDrawn, test } from './test'

test.use({ map: 'light' })

const OUTLINE_SAID = 'Outline from OpenStreetMap, may be out of date.'
/** The legend of a view that draws the hatch. */
const HATCHED = `Glacier: crevasses possible anywhere on it, and outside the hatch too. ${OUTLINE_SAID}`
/** The legend of a view that draws none. */
const UNMARKED =
  'Glacier in or near this view, not marked here: crevasses possible anywhere on it and around it. Relief shows its outline, from OpenStreetMap, may be out of date.'
/** The card of a point on the ice. */
const ON_IT = `Glacier: crevasses possible anywhere. ${OUTLINE_SAID}`
/** However it goes on: an absent line must not pass for a reworded one. */
const ANY_NOTE = /^Glacier[: ]/
/** A chairlift of the Cerler ski area, with its own tile in the committed archive. [lng, lat]. */
const CERLER: [number, number] = [0.5451, 42.5742]
/** An invented outline round a place, so that its edges are known. */
const outlineRound = ([lng, lat]: [number, number]) => ({
  west: lng - 0.005,
  east: lng + 0.005,
  south: lat - 0.003,
  north: lat + 0.003,
})
/** East of the outline and still in sight. */
const OFF_ICE: [number, number] = [0.6575, 42.6385]

/** The outline cut to each tile it touches, at the zooms the map and the card read. */
function glacierTiles(centre: [number, number]) {
  const outline = outlineRound(centre)
  return [11, 12, 13, 14].flatMap((z) => {
    const n = 2 ** z
    const px = (lng: number) => ((lng + 180) / 360) * n
    const py = (lat: number) =>
      ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n
    const min = tileOf(outline.north, outline.west, z)
    const max = tileOf(outline.south, outline.east, z)
    const tiles = []
    for (let x = min.x; x <= max.x; x++) {
      for (let y = min.y; y <= max.y; y++) {
        const cut = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 4096)
        const [w, e] = [cut(px(outline.west) - x), cut(px(outline.east) - x)]
        const [t, b] = [cut(py(outline.north) - y), cut(py(outline.south) - y)]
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

async function mockGlacier(page: Page, centre = ON_ICE) {
  const archive = writePmtiles(glacierTiles(centre), { tileType: 'mvt' })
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
  test('says in every view what it marks and what it does not', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 13.3)
    await expect(page.getByText(HATCHED)).toBeVisible()
    for (const view of VIEWS) {
      await pickView(page, view)
      const hatched = ['Relief', 'Slope', 'Sun'].includes(view)
      await expect(page.getByText(hatched ? HATCHED : UNMARKED), view).toBeVisible()
      await expect(page.getByText(ANY_NOTE), view).toHaveCount(1)
      await expect.poll(() => opacity(page), view).toBe(hatched ? 1 : 0)
      await expect(page.locator('.glacier-note__swatch'), view).toHaveCount(hatched ? 1 : 0)
    }
  })

  test('says the warning on a map tilted to the horizon', async ({ page }) => {
    await mockGlacier(page)
    await page.goto(`/#13.3/${ON_ICE[1]}/${ON_ICE[0]}/0/80`)
    await expect(page.getByText(HATCHED)).toBeVisible()
  })

  // Between ridges the corners of the screen fall on near ground, and the drawn map is not asked
  // for what lies between them.
  test('says the warning while other data is still on its way', async ({ page }) => {
    await mockGlacier(page)
    // Never answered, so that the map never rests.
    await page.route('**/basemap-data/basemap.pmtiles', () => {})
    await open(page, 13.3)
    await expect(page.getByText(HATCHED)).toBeVisible()
    expect(await page.evaluate(() => window.__ubacMap?.loaded())).toBe(false)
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
      await expect(card(page).getByText(ON_IT), `z${zoom}`).toBeVisible()
    }
  })

  test('says in the card of a point beside it only what its legend says', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 13.3, ON_ICE, pinned(OFF_ICE))
    await expect(card(page).getByText('Copy')).toBeVisible()
    await rested(page)
    await expect(card(page).getByText(ON_IT)).toHaveCount(0)
  })

  test('says in the card that the data did not load', async ({ page }) => {
    await page.route('**/basemap-data/ubac-muntanya-pyrenees.pmtiles', (route) =>
      route.fulfill({ status: 500 }),
    )
    await open(page, 13.3, ON_ICE, pinned(ON_ICE))
    await expect(card(page).getByText('Glacier data did not load.')).toBeVisible()
  })

  test('says there is ice at Aneto from the real archive', async ({ page }) => {
    await open(page, 12, ON_ICE)
    await expect(page.getByText(HATCHED)).toBeVisible()
  })

  test('has no line and no error in a resort without ice', async ({ page }) => {
    const errors: string[] = []
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, 14.3, CERLER, pinned(CERLER))
    await expect(card(page).getByText('Copy')).toBeVisible()
    await rested(page)
    await expect(page.getByText(ANY_NOTE)).toBeHidden()
    expect(errors.filter((e) => /glacier/i.test(e))).toEqual([])
  })

  test('draws the glacier as in the visual baseline', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 13.3)
    await expect(page.getByText(HATCHED)).toBeVisible()
    // The credit folds a few seconds after the map loads: look at the lasting state.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
    await expect(page).toHaveScreenshot('glacier-relief.png', { maxDiffPixels: 400 })
  })
})

test.describe('glacier hatch on the 3D terrain (#332)', () => {
  // The light map has no terrain.
  test.use({ map: 'real' })

  // The dashes keep their size on screen only if the pictures on the terrain follow the zoom.
  test('draws the ice again while the map zooms', async ({ page }) => {
    await mockGlacier(page)
    await open(page, 13)
    await expect(page.getByText(HATCHED)).toBeVisible()
    await rested(page)
    const behind = await page.evaluate(async () => {
      const map = window.__ubacMap as unknown as {
        getZoom: () => number
        getLayer: (id: string) => object
        jumpTo: (camera: { zoom: number }) => void
        redraw: () => void
        terrain: {
          tileManager: {
            getRenderableTiles: () => { rttObjects: { fingerprint: { _zoom: number } }[] }[]
          }
        }
      }
      const STEPS = 60
      for (let i = 1; i <= STEPS; i++) {
        map.jumpTo({ zoom: 13 + (0.9 * i) / STEPS })
        map.redraw()
      }
      const drawn = map.terrain.tileManager
        .getRenderableTiles()
        .flatMap((tile) => tile.rttObjects.map((picture) => picture.fingerprint._zoom))
      const layer = map.getLayer('mountain-glacier-area-pyrenees')
      return {
        // What the hatch replaces to have no fade: MapLibre must still have it.
        fades: 'getCrossfadeParameters' in Object.getPrototypeOf(layer),
        pictures: drawn.length,
        most: Math.max(...drawn.map((z) => map.getZoom() - z)),
      }
    })
    expect(behind.fades).toBe(true)
    expect(behind.pictures).toBeGreaterThan(0)
    // Without the redraw they are all from zoom 13, 0.9 behind.
    expect(behind.most).toBeLessThan(0.45)
  })
})

/** In sight and on top: nothing lies over its middle. */
async function inSight(locator: Locator) {
  await expect(locator).toBeInViewport()
  await expect
    .poll(() =>
      locator.evaluate((element) => {
        const box = element.getBoundingClientRect()
        const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
        return element.contains(top)
      }),
    )
    .toBe(true)
}

/** The control is where it was after the warning leaves with the ice, from far away. */
async function stays(page: Page, control: Locator, note: Locator, farZoom: number) {
  const zoom = async (level: number) => {
    await page.evaluate((level) => window.__ubacMap?.jumpTo({ zoom: level }), level)
    await rested(page)
  }
  await expect(note).toBeVisible()
  const near = await page.evaluate(() => window.__ubacMap?.getZoom() ?? 0)
  // Once its panel has come in.
  const at = () =>
    control.evaluate(async (element) => {
      await Promise.all(
        element
          .closest('section')
          ?.getAnimations()
          .map((a) => a.finished) ?? [],
      )
      return element.getBoundingClientRect().y
    })
  // Less than 2 px: heights are not whole numbers.
  const still = () => expect.poll(async () => Math.abs((await at()) - withNote)).toBeLessThan(2)
  await rested(page)
  const withNote = await at()
  await zoom(farZoom)
  await expect(note).toBeHidden()
  await still()
  await zoom(near)
  await expect(note).toBeVisible()
  await still()
}

// The smallest phones we have in mind, and an iPhone 13 with Safari's bars.
for (const [width, height] of [
  [390, 664],
  [320, 568],
] as const) {
  test.describe(`glacier warning on a ${width} x ${height} phone (#146)`, () => {
    test.beforeEach(async ({ page, isMobile }) => {
      test.skip(!isMobile, 'phone layout')
      await page.setViewportSize({ width, height })
    })

    test('is in the sheet of the open filter, and on the folded one', async ({ page }) => {
      await mockGlacier(page)
      await open(page, 13.3)
      await pickView(page, 'Filter')
      const filter = page.getByRole('region', { name: /[Ff]ilter/ })
      await inSight(filter.getByText(UNMARKED))
      await inSight(filter.getByRole('link', { name: 'Avalanche bulletins' }))
      // The whole rose, where the phone has the room for it.
      if (height > 640) await inSight(filter.getByRole('button', { name: 'S', exact: true }))
      await page.getByRole('button', { name: 'Close filter panel' }).click()
      await inSight(filter.getByText(UNMARKED))
    })

    test('comes and goes without moving Close', async ({ page }) => {
      test.skip(height < 640, 'no room to spare: a little movement is accepted')
      await mockGlacier(page)
      await open(page, 13.3)
      await pickView(page, 'Filter')
      const filter = page.getByRole('region', { name: /[Ff]ilter/ })
      await stays(
        page,
        filter.getByRole('button', { name: 'Close filter panel' }),
        filter.getByText(UNMARKED),
        10,
      )
    })

    test('comes and goes on the region card without moving its Close', async ({ page }) => {
      const region = [...REGIONS['ES-CT-RF']] as [number, number]
      await mockBulletin(page)
      await mockGlacier(page, region)
      await open(page, 11.5, region)
      await pickView(page, 'Avalanche')
      await tapRegion(page, 'ES-CT-RF')
      const card = page.getByRole('region', { name: 'Region bulletin' })
      await expect(card.getByText(/Valid until/)).toBeVisible()
      await stays(
        page,
        card.getByRole('button', { name: 'Close region bulletin' }),
        card.getByText(UNMARKED),
        10.5,
      )
    })

    test('stays while a line is drawn in Elevation', async ({ page }) => {
      await mockGlacier(page)
      await open(page, 13.3)
      await pickView(page, 'Elevation')
      await page.getByRole('button', { name: 'Draw', exact: true }).click()
      // The panel of the line keeps a copy it does not show on this phone (#341).
      await inSight(page.getByText(UNMARKED).filter({ visible: true }))
    })

    test('is on the card of a region', async ({ page }) => {
      const region = [...REGIONS['ES-CT-RF']] as [number, number]
      await mockBulletin(page)
      await mockGlacier(page, region)
      await open(page, 11.5, region)
      await pickView(page, 'Avalanche')
      await inSight(page.getByText(UNMARKED))
      // The legend ends under the compass row.
      await inSight(page.locator('.compass'))
      await tapRegion(page, 'ES-CT-RF')
      const card = page.getByRole('region', { name: 'Region bulletin' })
      await inSight(card.getByText(UNMARKED))
    })

    test('is on a docked card of a point beside the ice', async ({ page }) => {
      await mockGlacier(page)
      await open(page, 13.3, ON_ICE, pinned(OFF_ICE))
      await inSight(card(page).getByText(HATCHED))
    })
  })
}
