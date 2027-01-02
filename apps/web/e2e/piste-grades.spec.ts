import type { Page } from '@playwright/test'
import { tileOf } from '../../../packages/basemap-build/src/fixture'
import { encodeLines } from '../../../packages/map-engine/src/fixtures/encode-tile'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { pickView } from './map-views'
import { serveRanges } from './mapterhorn-mock'
import { atDesk, expect, frameDrawn, pressDraw, raise, test } from './test'

test.use({ map: 'light' })

const NOTE =
  "Piste colours: the resort's own grade. Grey, from closer: another grade, or none in the map data."
/** However it goes on: an absent line must not pass for a reworded one. */
const ANY_NOTE = /^Piste colours/
// A chairlift of the Cerler ski area (e2e/fixtures/basemap). [lng, lat].
const RESORT: [number, number] = [0.5451, 42.5742]
const ZOOM = 14.3
const FAR_ZOOM = 11

/**
 * One invented piste per grade, west to east through the middle of the resort tile, so that every
 * grade is in view and the names say which is which.
 */
const GRADES = ['novice', 'easy', 'intermediate', 'advanced', 'freeride', undefined] as const

const COLOURED = ['advanced', 'easy', 'intermediate', 'novice']

async function mockPistes(page: Page, grades: readonly (typeof GRADES)[number][] = GRADES) {
  const lines = grades.map((grade, i) => ({
    tags: {
      'piste:type': 'downhill',
      name: grade ?? 'ungraded',
      ...(grade && { 'piste:difficulty': grade }),
    },
    parts: [
      [
        [0, 1400 + i * 260],
        [4096, 1400 + i * 260],
      ] as [number, number][],
    ],
  }))
  // As the archives have them: all the pistes, and again those with a grade of the scale.
  const graded = lines.filter((line) => COLOURED.includes(line.tags.name))
  const layers = [encodeLines('piste', lines), encodeLines('piste_grade', graded)]
  const at = (z: number, data: Uint8Array) => ({ ...tileOf(RESORT[1], RESORT[0], z), data })
  // From afar only the graded ones, as the archives start them.
  const tiles = [at(FAR_ZOOM, encodeLines('piste_grade', graded)), at(14, Buffer.concat(layers))]
  const archive = writePmtiles(tiles, { tileType: 'mvt' })
  await page.route('**/basemap-data/ubac-muntanya-pyrenees.pmtiles', (route) =>
    serveRanges(route, archive),
  )
}

async function open(page: Page, zoom = ZOOM) {
  await page.goto(`/#${zoom}/${RESORT[1]}/${RESORT[0]}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** The names of the pistes MapLibre drew on the layers of one kind (`grade` or `piste`). */
const drawn = (page: Page, kind: 'grade' | 'piste') =>
  page.evaluate((cls) => {
    const map = window.__ubacMap
    if (!map?.loaded()) return null
    const layers = [`mountain-${cls}-pyrenees`]
    const names = map
      .queryRenderedFeatures(undefined, { layers })
      .map((f) => String(f.properties?.name ?? ''))
    return [...new Set(names)].sort()
  }, kind)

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

test.describe('piste colours by grade (#144)', () => {
  test('colours the graded pistes in Relief and leaves the rest grey', async ({ page }) => {
    await mockPistes(page)
    await open(page)
    await expect.poll(() => drawn(page, 'grade')).toEqual(COLOURED)
    await expect.poll(() => drawn(page, 'piste')).toContain('freeride')
    if (atDesk(page)) await raise(page)
    await expect(page.getByText(NOTE)).toBeVisible()
  })

  test('colours them from afar, where the grey ones have not started', async ({ page }) => {
    await mockPistes(page)
    await open(page, FAR_ZOOM)
    await expect.poll(() => drawn(page, 'grade')).toEqual(COLOURED)
    expect(await drawn(page, 'piste')).toEqual([])
    if (atDesk(page)) await raise(page)
    await expect(page.getByText(NOTE)).toBeVisible()
  })

  test('shows them grey in the views that paint the ground, and colours them back', async ({
    page,
  }) => {
    await mockPistes(page)
    await open(page)
    await expect.poll(() => drawn(page, 'grade')).toEqual(COLOURED)
    for (const view of ['Slope', 'Elevation', 'Avalanche', 'Filter'] as const) {
      await pickView(page, view)
      await expect.poll(() => drawn(page, 'grade'), view).toEqual([])
      await expect.poll(() => drawn(page, 'piste'), view).toContain('intermediate')
      await expect(page.getByText(ANY_NOTE)).toBeHidden()
    }
    await pickView(page, 'Relief')
    await expect.poll(() => drawn(page, 'grade')).toEqual(COLOURED)
  })

  test('shows them grey while a line is open, so that red means one thing', async ({ page }) => {
    await mockPistes(page)
    await open(page)
    await expect.poll(() => drawn(page, 'grade')).toEqual(COLOURED)
    await pressDraw(page)
    await expect.poll(() => drawn(page, 'grade')).toEqual([])
    await expect(page.getByText(ANY_NOTE)).toBeHidden()
  })

  test('colours the pistes of the real archive', async ({ page }) => {
    await open(page)
    await expect.poll(async () => (await drawn(page, 'grade'))?.length).toBeGreaterThan(0)
    if (atDesk(page)) await raise(page)
    await expect(page.getByText(NOTE)).toBeVisible()
  })

  test('says nothing of colours where no piste in view has one', async ({ page }) => {
    await mockPistes(page, ['freeride', undefined])
    await open(page)
    await expect.poll(() => drawn(page, 'piste')).toEqual(['freeride', 'ungraded'])
    await rested(page)
    expect(await drawn(page, 'grade')).toEqual([])
    await expect(page.getByText('Shading shows relief')).toBeVisible()
    await expect(page.getByText(ANY_NOTE)).toBeHidden()
  })

  test('draws the grades as in the visual baseline', async ({ page }) => {
    await mockPistes(page)
    await open(page)
    await expect.poll(() => drawn(page, 'grade')).toEqual(COLOURED)
    if (atDesk(page)) await raise(page)
    await expect(page.getByText(NOTE)).toBeVisible()
    // The credit folds a few seconds after the map loads: look at the lasting state.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
    await expect(page).toHaveScreenshot('piste-grades-relief.png', { maxDiffPixels: 400 })
  })
})
