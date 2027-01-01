import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'heights' })

/** What the map reads fails while `cut` is true, or is answered with `words` in place of data. */
async function cuttable(page: Page, words?: string) {
  const state = { cut: false }
  await mockMapterhorn(page)
  await mockDem(page)
  await page.route(/\.pmtiles/, (route) => {
    if (!state.cut) return route.fallback()
    return words ? route.fulfill({ status: 206, body: words }) : route.abort()
  })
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

test('ground answered with the page of a network to sign in to is read again', async ({ page }) => {
  const state = await cuttable(page, '<html>Sign in to this network</html>')
  await moveWithout(page, state)
  state.cut = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await whole(page)
})

test('ground shown with less detail is read again, and stays drawn meanwhile', async ({ page }) => {
  const state = { cut: true, asked: 0 }
  await mockMapterhorn(page)
  await mockDem(page)
  // The archives of the finest elevation, over the one of the planet, which answers.
  await page.route(/\/6-\d+-\d+\.pmtiles/, (route) => {
    state.asked++
    return state.cut ? route.abort() : route.fulfill({ status: 404 })
  })
  await page.goto('/#13.5/42.6314/0.6564')
  await page.locator('[data-map-ready]').waitFor()
  await whole(page)
  expect(state.asked).toBeGreaterThan(0)
  /** The elevation of each relief tile over z12 in view that is still the one marked before. */
  const ground = (mark: boolean) =>
    page.evaluate((first) => {
      type Drawn = { tileID: { canonical: { z: number } }; dem?: { old?: boolean } }
      const managers = Object.values(window.__ubacMap?.style.tileManagers ?? {})
      const all = managers
        .flatMap((m) => m._inViewTiles.getAllTiles() as unknown as Drawn[])
        .flatMap(({ tileID, dem }) => (dem && tileID.canonical.z > 12 ? dem : []))
      if (first) for (const dem of all) dem.old = true
      return { all: all.length, old: all.filter(({ old }) => old).length }
    }, mark)
  const before = await ground(true)
  expect(before.all).toBeGreaterThan(0)

  // Still cut: it is asked for in vain, twice, so the first answers are in. What is drawn stays.
  for (let round = 0; round < 2; round++) {
    const { asked } = state
    await expect.poll(() => state.asked).toBeGreaterThan(asked)
  }
  expect((await ground(false)).old).toBe(before.old)

  state.cut = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect.poll(async () => (await ground(false)).old).toBe(0)
  await whole(page)
})
