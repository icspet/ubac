import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'heights' })

/** Everything the map reads fails while `cut` is true. */
async function cuttable(page: Page) {
  const state = { cut: false }
  await mockMapterhorn(page)
  await mockDem(page)
  await page.route(/\.pmtiles/, (route) => (state.cut ? route.abort() : route.fallback()))
  return state
}

/** Tiles in view by their state, over all the sources. */
const tiles = (page: Page) =>
  page.evaluate(() => {
    const managers = Object.values(window.__ubacMap?.style.tileManagers ?? {})
    const states = managers.flatMap((m) => m._inViewTiles.getAllTiles().map(({ state }) => state))
    const count = (state: string) => states.filter((s) => s === state).length
    return { failed: count('errored'), all: states.length, ready: count('loaded') }
  })

/** Goes, with the connection cut, to ground the map has not read. */
async function moveWithout(page: Page, state: { cut: boolean }) {
  await page.goto('/#5/46/3')
  await page.locator('[data-map-ready]').waitFor()
  await expect.poll(async () => (await tiles(page)).ready).toBeGreaterThan(0)
  state.cut = true
  await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.6564, 42.6314], zoom: 12 }))
  await expect.poll(async () => (await tiles(page)).failed).toBeGreaterThan(3)
}

const whole = (page: Page) =>
  expect
    .poll(async () => {
      const { failed, all, ready } = await tiles(page)
      return { failed, missing: all - ready }
    })
    .toEqual({ failed: 0, missing: 0 })

test('the ground that failed is read again when the connection is back', async ({ page }) => {
  const state = await cuttable(page)
  await moveWithout(page, state)
  state.cut = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await whole(page)
})

test('it is read again when the browser says nothing of the cut', async ({ page }) => {
  const state = await cuttable(page)
  await moveWithout(page, state)
  state.cut = false
  await whole(page)
})
