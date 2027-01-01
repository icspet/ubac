import { test as base, expect, type Locator, type Page } from '@playwright/test'
import { mockBulletinFiles } from './bulletin-mock'
import { mockForecast } from './forecast-mock'
import { mockStations } from './stations-mock'

export * from '@playwright/test'

/**
 * Which map a test draws. `real` is what users get. `heights` is the same map with a quarter of the
 * pixels each way, which a runner with no GPU draws faster: for tests that need the ground or the
 * camera and do not look at the picture. `light` has no 3D relief either: for tests of controls,
 * texts, focus and positions. Slope and avalanche data, filter painting, points placed on a tilted
 * map, baselines and timings need `real`.
 */
export type MapKind = 'light' | 'heights' | 'real'

/**
 * Every spec chooses with `test.use({ map })` (`scripts/check-specs.mjs` checks it). One test or
 * group overrides its file with the tag `@real-map` or `@light-map`. A visual baseline is always
 * drawn with the real map.
 */
export const test = base.extend<{ map: MapKind }>({
  map: ['real', { option: true }],
  page: async ({ page, map }, use, info) => {
    const real = info.tags.includes('@real-map') || info.title.includes('visual baseline')
    const kind = real ? 'real' : info.tags.includes('@light-map') ? 'light' : map
    if (kind !== 'real') {
      await page.addInitScript((drawn) => {
        window.__ubacTestMap = drawn
      }, kind)
    }
    // For every spec, so that none asks the real Open-Meteo. A later route of a spec wins.
    await mockForecast(page)
    // A pinned point asks for its bulletin too (spec 014): none asks the real avalanche.report.
    await mockBulletinFiles(page, {}, { quiet: true })
    // Nor the real snow stations (spec 020).
    await mockStations(page)
    await use(page)
  },
})

/**
 * The legend of the view on, or what its sheet shows at the low height on a phone held upright
 * (spec 022): what nothing may cover.
 */
export const LEGEND = ':is(.legend, .view-sheet:not([hidden]) .view-sheet__head)'

/** The sheet on screen: with a line on the map there is one behind the other tab. */
export const SHEET = '.view-sheet:not([hidden])'

/** What is said of a line: a panel of its own, or the sheet of a phone held upright. */
export const LINE = ':is(.track-panel, .view-sheet--line)'

/** The zone switcher, which a phone does not draw (spec 022). */
export const switcher = (width: number) => (width > 720 ? ['.chrome--bottom .segmented'] : [])

/**
 * The tag of a test that sets its own screen size: only the project of that size runs it
 * (`playwright.config.ts`). `test.skip` in its body would open the page first.
 */
export const sizeTag = (phone: boolean) => (phone ? '@phone-size' : '@computer-size')

/** The credit opens by itself with a new source, over what is under it. Closed from the page, with
    nothing to wait for: it closes by itself too. */
export const closeCredit = (page: Page) =>
  page.evaluate(() =>
    document
      .querySelector<HTMLElement>('.maplibregl-compact-show .maplibregl-ctrl-attrib-button')
      ?.click(),
  )

/** The sheet of a phone from its low height to the middle one, where all of it is used. */
export async function raise(page: Page) {
  if (!(await page.locator(`${SHEET}[data-at="low"]`).isVisible())) return
  await page.getByRole('button', { name: 'Change the height of the panel' }).press('ArrowUp')
  await settled(page.locator(SHEET))
}

/** Whether the filter is in the sheet of a phone held upright, open and folded (spec 022). */
export const inSheet = (page: Page) => {
  const { width = 0, height = 0 } = page.viewportSize() ?? {}
  return width <= 720 && height > 500
}

/** The open filter: a panel of its own, or the sheet over its low height. */
export const filterPanel = (page: Page) =>
  page.getByRole('region', { name: inSheet(page) ? 'Terrain filter' : 'Filter terrain' })

export async function openFilter(page: Page) {
  if (inSheet(page)) await raise(page)
  else await page.getByRole('button', { name: /^Edit filter/ }).click()
}

/** Folds the filter, or takes the sheet down to its low height. */
export async function closeFilter(page: Page) {
  if (!inSheet(page)) return page.getByRole('button', { name: 'Close filter panel' }).click()
  await lowerSheet(page)
}

/** Goes to the tab of the view or of the line, where there are tabs. */
export async function showTab(page: Page, tab: 'view' | 'line' | 'places') {
  if (inSheet(page)) await page.locator(`.sheet-tabs input[value="${tab}"]`).check()
}

/** The sheet of an upright phone down at its low height, clear of the buttons of the map. */
export async function lowerSheet(page: Page) {
  if (!inSheet(page)) return
  const handle = page.getByRole('button', { name: 'Change the height of the panel' })
  await expect(async () => {
    await handle.press('ArrowDown')
    await expect(page.locator(SHEET)).toHaveAttribute('data-at', 'low', { timeout: 100 })
  }).toPass()
  await settled(page.locator(SHEET))
}

/** The charts of a line and its trim: folded in a panel, or at the full height of the sheet. */
export async function showCharts(page: Page) {
  if (!inSheet(page)) {
    const toggle = page.getByRole('button', { name: /^Charts( and trim)?$/ })
    // Not with the mouse: the chart opens under it, and Safari's engine takes that for a move.
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.press('Enter')
    return
  }
  await showTab(page, 'line')
  const handle = page.getByRole('button', { name: 'Change the height of the panel' })
  await expect(async () => {
    await handle.press('ArrowUp')
    await expect(page.locator(SHEET)).toHaveAttribute('data-at', 'full', { timeout: 100 })
  }).toPass()
  await settled(page.locator(SHEET))
}

/** Once the spring of the sheet has come to rest: still for some frames, however slow they are. */
export const settled = (sheet: Locator) =>
  sheet.evaluate(async (element) => {
    for (let last = Number.NaN, still = 0; still < 10; ) {
      await new Promise(requestAnimationFrame)
      const { y } = element.getBoundingClientRect()
      still = y === last ? still + 1 : 0
      last = y
    }
  })

/** Once what opens has finished growing in: until then it measures less than it is. */
export const grown = (locator: Locator) =>
  locator.evaluate((element) => Promise.all(element.getAnimations().map((a) => a.finished)))

/**
 * Once a frame has been drawn: what is placed by the height of another box (`publishHeight`) moves
 * in the frame after that box changes, and a slow machine takes its time to draw it.
 */
export const frameDrawn = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }),
  )

/**
 * Once the map stays where it is, with its ground read: when a flight to a line has landed, the map
 * moves again if a panel covers the line (`frameLine`).
 */
export const mapSettled = (page: Page) =>
  page.evaluate(async () => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    do {
      await new Promise((resolve) => {
        map.once('idle', resolve)
        map.triggerRepaint()
      })
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame)
      // With reduced motion it moves at once, and only its tiles tell.
    } while (map.isMoving() || !map.areTilesLoaded())
  })

/**
 * A picture of the page in the test's folder, for whoever is building to look at. Not on CI, where
 * nobody opens it and one can take seconds: a failed test leaves its trace there.
 */
export const keepPicture = async (page: Page, name: string) => {
  if (process.env.CI) return
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}
