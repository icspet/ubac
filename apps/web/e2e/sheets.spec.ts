import {
  type BulletinMock,
  card,
  DAY,
  HASH,
  mockBulletin,
  type Region,
  recordedBulletin,
  tapRegion,
} from './bulletin-mock'
import { pickView } from './map-views'
import { expect, type Locator, type Page, test } from './test'

test.use({ map: 'light' })

test.beforeEach(({ isMobile }) => {
  test.skip(!isMobile, 'the panels are at the bottom on a phone')
})

async function open(page: Page, hash = '#13/42.63/0.65') {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

const box = async (locator: Locator) => {
  const found = await locator.boundingBox()
  if (!found) throw new Error('not on screen')
  return found
}

/** Drags the head of a panel by its handle; a flick lets go while it still moves. */
async function drag(page: Page, panel: Locator, by: number, flick = false) {
  const { x, y, width } = await box(panel.locator('.sheet-handle'))
  const [cx, cy] = [x + width / 2, y + 10]
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx, cy + Math.sign(by) * 8)
  await page.mouse.move(cx, cy + by, { steps: flick ? 3 : 10 })
  if (!flick) await page.waitForTimeout(120)
  await page.mouse.up()
}

/** The panel, once it has stopped. It moves on every frame, and a busy machine draws few of them. */
async function still(panel: Locator) {
  await panel.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        let last = Number.NaN
        let same = 0
        const look = () => {
          const { y } = element.getBoundingClientRect()
          same = y === last ? same + 1 : 0
          last = y
          if (same === 10) resolve()
          else requestAnimationFrame(look)
        }
        look()
      }),
  )
  return box(panel)
}

const filter = (page: Page) => page.getByRole('region', { name: 'Filter terrain' })

test('the filter panel is dragged small, with its notes on screen, and back', async ({ page }) => {
  await open(page)
  await pickView(page, 'Filter')
  const panel = filter(page)
  // What it says of the data has arrived: that line changes the height of the panel.
  await expect(panel.getByText('No slope data for part of the view')).toBeVisible()
  const whole = await still(panel)
  await drag(page, panel, 180)
  const small = await still(panel)
  expect(small.y).toBeGreaterThan(whole.y + 100)
  await expect(panel.getByText('Slope is not avalanche danger.')).toBeInViewport({ ratio: 1 })
  await expect(panel.getByRole('link', { name: 'Avalanche bulletins' })).toBeInViewport({
    ratio: 1,
  })
  await drag(page, panel, -180)
  expect((await still(panel)).y).toBeCloseTo(whole.y, 0)
})

test('while the finger is down the panel is where the finger is', async ({ page }) => {
  await open(page)
  await pickView(page, 'Filter')
  const panel = filter(page)
  const { y: top } = await still(panel)
  const { x, y } = await box(panel.locator('.sheet-handle'))
  await page.mouse.move(x + 36, y + 10)
  await page.mouse.down()
  await page.mouse.move(x + 36, y + 20)
  for (const by of [40, 90, 60, 300]) {
    await page.mouse.move(x + 36, y + 20 + by)
    expect((await box(panel)).y).toBeCloseTo(top + by, 0)
  }
  await page.mouse.move(x + 36, y + 20)
  await page.mouse.up()
})

test('a flick down closes the filter panel', async ({ page }) => {
  await open(page)
  await pickView(page, 'Filter')
  const panel = filter(page)
  await still(panel)
  await drag(page, panel, 420, true)
  await expect(panel.locator('.filter-body')).toHaveCount(0)
})

test('the handle works with the keyboard, and a tab opens the panel again', async ({ page }) => {
  await open(page)
  await pickView(page, 'Filter')
  const panel = filter(page)
  const whole = await still(panel)
  await panel.getByRole('button', { name: 'Shrink the filter panel to see the map' }).press('Enter')
  expect((await still(panel)).y).toBeGreaterThan(whole.y + 100)
  await expect(panel.getByRole('button', { name: 'Show the whole filter panel' })).toHaveAttribute(
    'aria-expanded',
    'false',
  )
  await panel
    .locator('.filter-tabs label', { has: page.getByRole('radio', { name: /^Slope/ }) })
    .click()
  expect((await still(panel)).y).toBeLessThan(whole.y + 100)
})

test('a small region card keeps its level, its validity and its link', async ({ page }) => {
  await mockBulletin(page)
  await open(page, HASH)
  await pickView(page, 'Avalanche')
  await tapRegion(page, 'ES-CT-RF')
  const panel = card(page)
  await expect(panel.getByText('Danger by elevation')).toBeVisible()
  const whole = await still(panel)
  await panel.getByRole('button', { name: 'Shrink the region panel to see the map' }).press('Enter')
  expect((await still(panel)).y).toBeGreaterThan(whole.y + 50)
  await expect(panel.locator('.region-card__headline')).toBeInViewport({ ratio: 1 })
  const body = await box(panel.locator('.region-card__body'))
  const kept = panel.locator('[data-sheet-keeps]')
  for (const one of await kept.all()) {
    const { y, height } = await box(one)
    expect(y).toBeGreaterThanOrEqual(body.y - 1)
    expect(y + height).toBeLessThanOrEqual(body.y + body.height + 1)
  }
  await expect(panel.getByRole('link', { name: 'Official bulletin' })).toBeInViewport({ ratio: 1 })
})

/** The whole of a text is inside the part of the card that gives way. */
async function inSight(page: Page, text: string | RegExp) {
  const panel = card(page)
  await expect(panel.getByText(text)).toBeVisible()
  await still(panel)
  const body = await box(panel.locator('.region-card__body'))
  const { y, height } = await box(panel.getByText(text))
  expect(y).toBeGreaterThanOrEqual(body.y - 1)
  expect(y + height).toBeLessThanOrEqual(body.y + body.height + 1)
  await expect(panel.getByRole('link', { name: 'Official bulletin' })).toBeInViewport({ ratio: 1 })
}

/** Opens a region whose bulletin does not come until it is let through. */
async function openHeld(page: Page, region: Region, service: string, mock: BulletinMock = {}) {
  await mockBulletin(page, mock)
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(`**/*${service}.json`, async (route) => {
    await held
    await route.fallback()
  })
  await open(page, HASH)
  await pickView(page, 'Avalanche')
  await tapRegion(page, region)
  await expect(card(page).locator('.region-card__headline')).toBeVisible()
  await still(card(page))
  return release
}

const shrink = (page: Page) =>
  card(page).getByRole('button', { name: 'Shrink the region panel to see the map' }).press('Enter')

test('a bulletin that arrives with the card small is measured whole', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  const release = await openHeld(page, 'FR-66', 'FR')
  await shrink(page)
  await inSight(page, 'Loading')
  release()
  await inSight(page, /^Valid until/)
  // Dragged up it opens whole, and no further than the panel goes.
  await drag(page, card(page), -120)
  await still(card(page))
  await expect(
    card(page).getByRole('button', { name: 'Shrink the region panel to see the map' }),
  ).toBeVisible()
  await expect(card(page).getByRole('link', { name: 'Official bulletin' })).toBeInViewport({
    ratio: 1,
  })
})

test('a bulletin that arrives while the card is dragged keeps its validity in sight', async ({
  page,
}) => {
  const release = await openHeld(page, 'ES-CT-RF', 'ES-CT')
  const { x, y } = await box(card(page).locator('.sheet-handle'))
  await page.mouse.move(x + 36, y + 10)
  await page.mouse.down()
  await page.mouse.move(x + 36, y + 20)
  await page.mouse.move(x + 36, y + 24)
  release()
  await expect(card(page).getByText('Danger by elevation')).toBeAttached()
  const small = card(page).locator('.region-card__body')
  const left = (await box(small)).height
  await page.mouse.move(x + 36, y + 24 + left / 2, { steps: 5 })
  await page.waitForTimeout(120)
  await page.mouse.up()
  await inSight(page, /^Valid until/)
})

test('a small card says that its bulletin did not load', async ({ page }) => {
  const release = await openHeld(page, 'ES-CT-RF', 'ES-CT', {
    files: { [`${DAY}-ES-CT.json`]: 500 },
  })
  release()
  await expect(card(page).getByText(/^Cannot load this bulletin/)).toBeVisible()
  await shrink(page)
  await inSight(page, /^Cannot load this bulletin/)
})

test('a small card keeps the warning of a second service', async ({ page }) => {
  const regional = JSON.stringify(recordedBulletin('ES-CT')).replaceAll('ES-CT-RF', 'IT-34-VI-01')
  await mockBulletin(page, {
    files: {
      [`${DAY}.ratings.json`]: { maxDangerRatings: { 'IT-34-VI-01': 2, 'IT-MeteoMont-02-3': 3 } },
      [`${DAY}-IT-34.json`]: JSON.parse(regional),
    },
  })
  await open(page, '#5.9/45.69/11.2')
  await pickView(page, 'Avalanche')
  await tapRegion(page, 'IT-34-VI-01')
  await expect(card(page).getByText('Danger by elevation')).toBeVisible()
  await shrink(page)
  await inSight(page, /covers part or all of this region: 3/)
})

test('a small card keeps its words when they take more lines', async ({ page }) => {
  await mockBulletin(page)
  await open(page, HASH)
  await pickView(page, 'Avalanche')
  await tapRegion(page, 'ES-CT-RF')
  await expect(card(page).getByText('Danger by elevation')).toBeVisible()
  await shrink(page)
  await inSight(page, /^Valid until/)
  await page.setViewportSize({ width: 320, height: 780 })
  await inSight(page, /^Valid until/)
})

test('a panel does not follow a mouse with no button pressed', async ({ page }) => {
  await open(page)
  await pickView(page, 'Filter')
  const panel = filter(page)
  const { y: top } = await still(panel)
  const { x, y } = await box(panel.locator('.sheet-handle'))
  await page.mouse.move(x + 36, y + 6)
  await page.mouse.down()
  await page.mouse.move(x + 36, y - 60)
  await page.mouse.up()
  await page.mouse.move(x + 36, y + 6)
  await page.mouse.move(x + 36, y + 26, { steps: 4 })
  expect((await box(panel)).y).toBeCloseTo(top, 0)
})

test('the card of a point is dragged down to close it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await open(page)
  await page.locator('.maplibregl-canvas').click({ position: { x: 180, y: 250 } })
  const panel = page.locator('.readout__card[data-pinned="true"]')
  await expect(panel).toBeVisible()
  await still(panel)
  await drag(page, panel, 60)
  await still(panel)
  await expect(panel).toBeVisible()
  await drag(page, panel, 250)
  await expect(panel).toHaveCount(0)
})
