import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import type { Route } from '@playwright/test'
import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { DAY, mockBulletin } from './bulletin-mock'
import { serveRanges } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Locator, type Page, test } from './test'
import { withoutIce } from './without-ice'

test.use({ map: 'light' })

// Spec 014: the official danger on the point card. avalanche.report is mocked, never asked.

/** An invented relief whose north half faces north and whose south half faces south. */
const BANDS: [number, number][] = [
  [256, -20],
  [512, 20],
]
// Both in the recorded shape of ES-AR-18 alone, above 3000 m.
const NORTH = at(150, 128)
const SOUTH = at(400, 128)

const link = ([lng, lat]: [number, number]) =>
  `/?point=${lat.toFixed(5)},${lng.toFixed(5)}#12/${lat.toFixed(4)}/${lng.toFixed(4)}`

const FILE = `${DAY}-ES-AR.json`
const RATINGS = `${DAY}.ratings.json`
const AFTER = '2026-12-22T19:00:00+01:00'

const rating = (mainValue: string, elevation: object, validTimePeriod = 'all_day') => ({
  mainValue,
  elevation,
  validTimePeriod,
})

/** 2 below 2000 m and 3 above, with a wind slab on the north-eastern side. */
const bulletin = (
  dangerRatings = [
    rating('moderate', { upperBound: '2000' }),
    rating('considerable', { lowerBound: '2000' }),
  ],
) => ({
  bulletins: [
    {
      regions: [{ regionID: 'ES-AR-18' }],
      validTime: { startTime: '2026-12-21T16:00:00+01:00', endTime: '2026-12-22T18:00:00+01:00' },
      source: { provider: { name: 'Aludes Aragón', website: 'https://aludes.aragon.es/' } },
      dangerRatings,
      avalancheProblems: [
        { problemType: 'wind_slab', aspects: ['N', 'NE', 'E'], elevation: { lowerBound: '2000' } },
      ],
    },
  ],
})

const ratings = (level?: number) => ({
  maxDangerRatings: level ? { 'ES-AR-18': level } : {},
})

const FILES = { [FILE]: bulletin(), [RATINGS]: ratings(3) }

const NO_PROBLEM =
  'The bulletin names no problem for this aspect and elevation. The danger level still applies.'
/** Words that would read as permission (constitution I). */
const PERMISSION = /\b(safe|safer|good|great|perfect|stable|recommended|easy)\b/i

const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })
const line = (page: Page) => card(page).locator('.point-danger')
const level = (page: Page) => line(page).locator('.point-danger__level')
const official = (page: Page) =>
  line(page)
    .getByRole('link', { name: /Official bulletin/ })
    .first()
const entry = (page: Page) => line(page).locator('.point-danger__entry')
const details = (page: Page) =>
  card(page).getByRole('button', { name: 'Avalanche bulletin details' })
const panel = (page: Page) => line(page).locator('.info__panel')
const retry = (page: Page) =>
  card(page).getByRole('button', { name: 'Try again, avalanche bulletin' })
const close = (page: Page) => page.getByRole('button', { name: 'Close point readout' })

async function open(
  page: Page,
  point = NORTH,
  files: Record<string, unknown> = FILES,
  now?: string,
) {
  const asked = await mockBulletin(page, { files, ...(now ? { now } : {}) })
  await mockSlopedDem(page, { bands: BANDS })
  await page.goto(link(point))
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
  return asked
}

/** A short screen, where the pinned card is docked at the bottom (spec 012, FR-008). */
const short = (size: { width: number; height: number }) =>
  size.height <= 500 || (size.width <= 720 && size.height < 800)

/** Whether the card has room for the region's name and the problems. */
const roomy = (page: Page) => {
  const size = page.viewportSize()
  return Boolean(size && size.width >= 380 && size.height >= 800)
}

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  if (!found) throw new Error(`not on the page: ${locator}`)
  return found
}

const atRest = (page: Page) =>
  card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))

test('says the level of this height and the problem of this aspect', async ({ page }) => {
  await open(page)
  await expect(level(page)).toHaveText(['3 Considerable'])
  // Its validity, its service and the way to it, on every screen (spec 007, FR-006).
  await expect(entry(page).locator('.point-danger__when')).toHaveText('Until 22 Dec, 18:00')
  await expect(entry(page)).toContainText('Aludes Aragón')
  await expect(official(page)).toHaveAttribute('href', 'https://aludes.aragon.es/')
  await expect(line(page)).toContainText('Above 2000 m')
  await expect(line(page)).toContainText('Whole region, not this slope')
  await expect(level(page).locator('.danger__swatch')).toHaveAttribute('data-level', '3')
  if (roomy(page)) {
    await expect(line(page).locator('.point-danger__label')).toBeVisible()
    await expect(line(page).locator('.point-danger__problems')).toHaveText('Wind slab: N NE E.')
  }
  // Slope and danger stay apart: the danger is not among the terrain figures.
  await expect(card(page).locator('.readout__figures dd')).toHaveCount(3)

  await details(page).click()
  await expect(panel(page)).toContainText('At this point')
  await expect(panel(page)).toContainText('Wind slab')
  await expect(panel(page)).toContainText('Below 2000 m')
  await expect(panel(page)).toContainText('Danger by elevation, whole region')
  await expect(panel(page)).toContainText('for a whole region, not for this slope')
  await expect(panel(page).getByRole('link', { name: /^Official bulletin/ })).toHaveAttribute(
    'href',
    'https://aludes.aragon.es/',
  )
  await expect(card(page)).not.toContainText(PERMISSION)
  const { violations } = await new AxeBuilder({ page }).include('.readout__card').analyze()
  expect(violations).toEqual([])

  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
  await expect(details(page)).toBeFocused()
})

test('keeps the level where the bulletin names no problem for the point', async ({ page }) => {
  await open(page, SOUTH)
  await expect(level(page)).toHaveText(['3 Considerable'])
  await expect(level(page).locator('.danger__swatch')).toHaveAttribute('data-level', '3')
  if (roomy(page)) {
    await expect(line(page).locator('.point-danger__problems')).toHaveText(NO_PROBLEM)
  }
  await details(page).click()
  await expect(panel(page)).toContainText(NO_PROBLEM)
  // The others of the region are there, with their published aspects.
  await expect(panel(page)).toContainText('All avalanche problems')
  await expect(panel(page)).toContainText('Aspects: N NE E')
  await expect(card(page)).not.toContainText(PERMISSION)
})

test('shows morning and afternoon', async ({ page }) => {
  const split = bulletin([
    rating('moderate', { lowerBound: '2000' }, 'earlier'),
    rating('high', { lowerBound: '2000' }, 'later'),
  ])
  await open(page, NORTH, { [FILE]: split, [RATINGS]: ratings(4) })
  await expect(level(page)).toHaveText(['2 Moderate', '4 High'])
  await expect(entry(page)).toContainText(['Earlier', 'Later'])
  // Each with its own validity and link.
  await expect(line(page).locator('.point-danger__when')).toHaveText([
    'Until 22 Dec, 18:00',
    'Until 22 Dec, 18:00',
  ])
  await expect(line(page).getByRole('link', { name: /Official bulletin/ })).toHaveCount(2)
})

const states = [
  {
    name: 'no bulletin',
    files: { [FILE]: 404, [RATINGS]: 404 },
    words: 'No bulletin for today',
  },
  {
    name: 'a bulletin that cannot be read',
    files: { [FILE]: 'not a bulletin', [RATINGS]: ratings() },
    words: 'Bulletin cannot be read',
  },
  {
    name: 'a bulletin that does not load',
    files: { [FILE]: 503, [RATINGS]: 503 },
    words: 'Bulletin did not load',
  },
]

for (const { name, files, words } of states) {
  test(`says there is ${name}, with the official link`, async ({ page }) => {
    await open(page, NORTH, files)
    await expect(line(page).locator('.point-danger__words')).toHaveText(words)
    await expect(level(page)).toHaveCount(0)
    await expect(official(page)).toBeVisible()
    await expect(official(page)).toHaveAttribute('href', /^https:\/\//)
    await expect(card(page)).not.toContainText(PERMISSION)
    await expect(retry(page)).toHaveCount(words === 'Bulletin did not load' ? 1 : 0)
    const { violations } = await new AxeBuilder({ page }).include('.point-danger').analyze()
    expect(violations).toEqual([])
  })
}

test('gives the day’s highest, and why, when only the rows do not load', async ({ page }) => {
  await open(page, NORTH, { [FILE]: 503, [RATINGS]: ratings(3) })
  await expect(level(page)).toHaveText(['3 Considerable'])
  await expect(line(page)).toContainText('Region’s highest today')
  await expect(entry(page)).toContainText('Highest of Tue 22 Dec')
  await expect(entry(page)).toContainText('Highest, Aludes Aragón, did not load')
  await expect(retry(page)).toBeVisible()
})

for (const size of [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
]) {
  test(`cuts neither the scope nor the note beside “Try again” at ${size.width} px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone size')
    await page.setViewportSize(size)
    await open(page, NORTH, { [FILE]: 503, [RATINGS]: ratings(3) })
    await expect(retry(page)).toBeVisible()
    await expect(line(page)).toContainText(/not (this )?slope/)
    for (const text of await line(page).locator('.point-danger__text span:visible').all()) {
      const cut = await text.evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(cut, (await text.textContent()) ?? '').toBeLessThanOrEqual(0)
    }
  })
}

test('tries again after a failure, and keeps the focus on the card', async ({ page }) => {
  await open(page, NORTH, { [FILE]: 503, [RATINGS]: 503 })
  await expect(retry(page)).toBeVisible()
  await page.route(`https://static.avalanche.report/**/${FILE}`, (route) =>
    route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: bulletin() }),
  )
  await retry(page).click()
  await expect(level(page)).toHaveText(['3 Considerable'])
  await expect(close(page)).toBeFocused()
})

test('says an expired bulletin has expired', async ({ page }) => {
  await open(page, NORTH, FILES, AFTER)
  await expect(entry(page)).toContainText('Expired 22 Dec, 18:00')
  await expect(line(page)).toContainText('Expired. A newer one may be out')
  await expect(line(page)).toContainText('Whole region, not this slope')
  await expect(level(page)).toHaveText(['3 Considerable'])
})

/** The next day's files: 4 everywhere, from `startTime` on. */
const nextDay = (startTime: string) => {
  const next = bulletin([rating('high', {})])
  for (const b of next.bulletins) {
    b.validTime = { startTime, endTime: '2026-12-23T18:00:00+01:00' }
  }
  return { '2026-12-23-ES-AR.json': next, '2026-12-23.ratings.json': ratings(4) }
}

test('shows the next day’s bulletin once today’s has ended and it is in force', async ({
  page,
}) => {
  await open(page, NORTH, { ...FILES, ...nextDay('2026-12-22T16:00:00+01:00') }, AFTER)
  await expect(level(page)).toHaveText(['4 High'])
  await expect(entry(page)).toContainText('Until 23 Dec, 18:00')
  await expect(line(page)).not.toContainText('Expired')
})

for (const [name, today] of [
  ['does not load', 503],
  ['does not have the region', { bulletins: [] }],
] as const) {
  test(`shows the next day’s bulletin in force when today’s ${name}`, async ({ page }) => {
    const files = { ...FILES, [FILE]: today, ...nextDay('2026-12-22T16:00:00+01:00') }
    await open(page, NORTH, files, AFTER)
    await expect(level(page)).toHaveText(['4 High'])
    await expect(entry(page)).toContainText('Until 23 Dec, 18:00')
  })
}

test('never shows the next day’s bulletin before it starts', async ({ page }) => {
  await open(page, NORTH, { ...FILES, ...nextDay('2026-12-23T00:00:00+01:00') }, AFTER)
  await expect(level(page)).toHaveText(['3 Considerable'])
  await expect(line(page)).toContainText('Expired. A newer one may be out')
})

test('changes to the newer bulletin when the one on the card ends', async ({ page }) => {
  const files = { ...FILES, ...nextDay('2026-12-22T16:00:00+01:00') }
  await open(page, NORTH, files, '2026-12-22T17:59:00+01:00')
  await expect(level(page)).toHaveText(['3 Considerable'])
  await page.clock.setFixedTime(new Date('2026-12-22T18:01:00+01:00'))
  // As when the tab is looked at again, without waiting for the minute.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(level(page)).toHaveText(['4 High'])
})

test('keeps the level where the height of the point cannot be read', async ({ page }) => {
  await mockBulletin(page, { files: FILES })
  await mockSlopedDem(page, { bands: BANDS, down: true })
  await page.goto(link(NORTH))
  await expect(card(page)).toContainText('The terrain here could not be read')
  await expect(level(page)).toHaveText(['3 Considerable'])
  await expect(entry(page)).toContainText('Highest, Aludes Aragón')
  await expect(line(page)).toContainText('Elevation unknown, highest shown')
  await expect(official(page)).toHaveAttribute('href', 'https://aludes.aragon.es/')
})

test('answers for the second point when it is tapped before the first answers', async ({
  page,
}) => {
  const held: Route[] = []
  // With the crevasse warning and the piste note, the legend reaches the place tapped.
  await withoutIce(page)
  await mockBulletin(page, { files: FILES })
  await page.route(`https://static.avalanche.report/**/${FILE}`, (route) => {
    held.push(route)
  })
  await mockSlopedDem(page, { bands: BANDS })
  await page.goto(link(NORTH))
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
  await expect.poll(() => held.length).toBe(1)
  const to = await page.evaluate((at) => window.__ubacMap?.project(at), SOUTH)
  const map = await box(page.locator('.map'))
  if (!to) throw new Error('no map')
  await page.mouse.click(map.x + to.x, map.y + to.y)
  await expect(card(page).locator('.readout__coordinates')).not.toContainText(NORTH[1].toFixed(3))
  for (const route of held) {
    await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: bulletin() })
  }
  await expect(level(page)).toHaveText(['3 Considerable'])
  await details(page).click()
  await expect(panel(page)).toContainText(NO_PROBLEM)
})

test('says it is loading, with the official link', async ({ page }) => {
  const held: Route[] = []
  await mockBulletin(page, { files: FILES })
  await page.route(`https://static.avalanche.report/**/${FILE}`, (route) => {
    held.push(route)
  })
  await mockSlopedDem(page, { bands: BANDS })
  await page.goto(link(NORTH))
  await expect(line(page).locator('.point-danger__words')).toHaveText('Loading bulletin')
  await expect(official(page)).toBeVisible()
  await expect(level(page)).toHaveCount(0)
})

test('says plainly that no region is here', async ({ page }) => {
  await mockBulletin(page, { files: FILES })
  // Shapes with a tile far from the point only.
  const elsewhere = writePmtiles([{ z: 8, x: 0, y: 0, data: new Uint8Array([0]) }], {
    metadata: { name: 'Elsewhere' },
  })
  await page.route('https://static.avalanche.report/eaws-regions.pmtiles', (route) =>
    serveRanges(route, elsewhere),
  )
  await mockSlopedDem(page, { bands: BANDS })
  await page.goto(link(NORTH))
  await expect(line(page).locator('.point-danger__words')).toHaveText('No bulletin region here')
  await expect(line(page)).toContainText('That does not mean no danger.')
  await expect(official(page)).toHaveAttribute('href', 'https://www.avalanches.org/')
  await expect(details(page)).toHaveCount(0)
})

const split = (bound: object, ...levels: [string, string]) => [
  rating(levels[0], bound, 'earlier'),
  rating(levels[1], bound, 'later'),
]

/** A file with a bulletin of its own for each region. */
const regions = (provider: string, of: Record<string, object[]>) => ({
  bulletins: Object.entries(of).map(([regionID, dangerRatings]) => ({
    regions: [{ regionID }],
    validTime: { startTime: '2026-12-21T16:00:00+01:00', endTime: '2026-12-22T18:00:00+01:00' },
    source: { provider: { name: provider } },
    dangerRatings,
  })),
})

const TWO_LEVELS = [
  {
    name: 'an expired bulletin',
    point: SOUTH,
    now: AFTER,
    files: {
      [FILE]: bulletin(split({ lowerBound: '2000' }, 'moderate', 'high')),
      [RATINGS]: ratings(4),
    },
    when: 'Expired 22 Dec, 18:00',
    who: ['Earlier, Aludes Aragón', 'Later, Aludes Aragón'],
  },
  {
    name: 'a later level taken in doubt, of Météo-France',
    point: [-0.17, 42.918] as [number, number],
    files: {
      [`${DAY}-FR.json`]: regions('Météo-France', {
        'FR-66': split({ lowerBound: 'treeline' }, 'moderate', 'high'),
      }),
      [RATINGS]: { maxDangerRatings: { 'FR-66': 4 } },
    },
    when: 'Until 22 Dec, 18:00',
    who: ['Earlier, highest, Météo-France', 'Later, highest, Météo-France'],
  },
  {
    // On the border of two regions of Aragón.
    name: 'two regions of one service',
    point: [0.416, 42.576] as [number, number],
    files: {
      [FILE]: regions('Aludes Aragón', {
        'ES-AR-15': [{ mainValue: 'considerable' }],
        'ES-AR-16': [{ mainValue: 'moderate' }],
      }),
      [RATINGS]: { maxDangerRatings: { 'ES-AR-15': 3, 'ES-AR-16': 2 } },
    },
    when: 'Until 22 Dec, 18:00',
    who: [/Posets, Aludes Aragón/, /Cotiella-Sierra de Chía, Aludes Aragón/],
  },
]

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 664 },
]) {
  for (const { name, point, now, files, when, who } of TWO_LEVELS) {
    test(`cuts nothing of two levels, ${name}, at ${size.width} px`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone size')
      await page.setViewportSize(size)
      await open(page, point, files, now)
      await expect(level(page)).toHaveCount(2)
      await expect(line(page).locator('.point-danger__who')).toHaveText(who)
      await expect(line(page).locator('.point-danger__when')).toHaveText([when, when])
      // Each row says something the other does not.
      const [first, second] = await entry(page).allInnerTexts()
      expect(first).not.toBe(second)
      const parts = line(page).locator(
        '.point-danger__level, .point-danger__when, .point-danger__who, .point-danger__text span:visible',
      )
      for (const part of await parts.all()) {
        // Across: an ellipsis. Down, words that wrapped out of a fixed line (the swatch aside).
        const cut = await part.evaluate((el) =>
          Math.max(
            el.scrollWidth - el.clientWidth,
            el.matches('.point-danger__level') ? 0 : el.scrollHeight - el.clientHeight,
          ),
        )
        expect(cut, (await part.textContent()) ?? '').toBeLessThanOrEqual(0)
      }
      for (const each of await entry(page).all()) {
        expect((await box(each)).height).toBeGreaterThanOrEqual(48)
      }
    })
  }
}

test('asks for the public files only, with nothing of the user or the point', async ({ page }) => {
  const sent: { url: string; headers: Record<string, string> }[] = []
  const pending: Promise<void>[] = []
  page.context().on('request', (request) => {
    if (!request.url().startsWith('https://static.avalanche.report/')) return
    pending.push(
      request.allHeaders().then((headers) => void sent.push({ url: request.url(), headers })),
    )
  })
  await open(page)
  await expect(level(page)).toHaveText(['3 Considerable'])
  await Promise.all(pending)

  const names = new Set(sent.map((s) => new URL(s.url).pathname.split('/').at(-1)))
  expect([...names].sort()).toEqual([FILE, RATINGS, 'eaws-regions.pmtiles'].sort())
  for (const { url, headers } of sent) {
    expect(headers.referer, url).toBeUndefined()
    expect(headers.cookie, url).toBeUndefined()
    expect(new URL(url).search, url).toBe('')
    // Never the whole archive of the shapes.
    if (url.endsWith('.pmtiles')) expect(headers.range, url).toMatch(/^bytes=\d+-\d+$/)
  }
  // The avalanche view stays off.
  expect(await page.evaluate(() => Boolean(window.__ubacMap?.getSource('ubac-bulletin')))).toBe(
    false,
  )
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText('avalanche.report')
  await close(page).click()
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).not.toContainText('avalanche.report')
})

test('asks for nothing while a mouse only hovers', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a mouse is on the desktop')
  const asked = await mockBulletin(page, { files: FILES })
  await mockSlopedDem(page, { bands: BANDS })
  await page.goto(`/#12/${NORTH[1].toFixed(4)}/${NORTH[0].toFixed(4)}`)
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
  const map = await box(page.locator('.map'))
  await page.mouse.move(map.x + map.width / 2, map.y + map.height / 2)
  await page.mouse.move(map.x + map.width / 2 + 3, map.y + map.height / 2 + 3)
  await expect(card(page).locator('dd').first()).toBeVisible()
  await expect(line(page)).toHaveCount(0)
  expect(asked).toEqual([])
})

const SPLIT = bulletin([
  rating('moderate', { lowerBound: '2000' }, 'earlier'),
  rating('high', { lowerBound: '2000' }, 'later'),
])

for (const { size, levels, answer, day } of [
  ...[
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 390, height: 664 },
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ].map((size) => ({ size, levels: ['3 Considerable'], answer: bulletin(), day: 3 })),
  ...[
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 390, height: 750 },
    { width: 390, height: 664 },
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ].map((size) => ({ size, levels: ['2 Moderate', '4 High'], answer: SPLIT, day: 4 })),
]) {
  const name = `${size.width}x${size.height} with ${levels.length} level(s)`
  test(`fits and moves nothing when it arrives at ${name}`, async ({ page, isMobile }) => {
    test.skip(isMobile !== size.width < 900, 'one project per size')
    await page.setViewportSize(size)
    const held: Route[] = []
    await mockBulletin(page, { files: { [FILE]: answer, [RATINGS]: ratings(day) } })
    await page.route(`https://static.avalanche.report/**/${FILE}`, (route) => {
      held.push(route)
    })
    await mockSlopedDem(page, { bands: BANDS })
    await page.goto(link(SOUTH))
    await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
    await expect(line(page).locator('.point-danger__words')).toHaveText('Loading bulletin')
    // The forecast is in, whatever it says on the mocked day.
    await expect(card(page).locator('.forecast__value')).not.toHaveText('Loading forecast')
    await expect.poll(() => held.length).toBe(1)
    await atRest(page)
    const boxes = async () =>
      Promise.all(
        [card(page), card(page).locator('.readout__figures'), close(page)].map((part) => box(part)),
      )
    const before = await boxes()
    await held[0]?.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: answer })
    await expect(level(page)).toHaveText(levels)
    await expect(details(page)).toBeVisible()
    expect(await boxes()).toEqual(before)

    // The point stays in sight, clear of the card.
    const point = await box(page.locator('.readout__mark'))
    const [x, y] = [point.x + point.width / 2, point.y + point.height / 2]
    const c = await box(card(page))
    expect(x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height).toBe(false)
    if (short(size)) {
      // Docked at the bottom, at full width, under the top row.
      expect(c).toMatchObject({ x: 0, width: size.width })
      expect(c.y + c.height).toBeCloseTo(size.height, 0)
      const row = await box(page.locator('.chrome--top'))
      expect(c.y).toBeGreaterThanOrEqual(row.y + row.height)
      expect(y).toBeGreaterThan(row.y + row.height)
      expect(y).toBeLessThan(c.y)
      // What it covers cannot be reached.
      await expect(page.locator('.chrome--bottom')).toBeHidden()
      await expect(page.locator('.legend')).toBeHidden()
    }
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.width).toBeLessThanOrEqual(size.width)
    expect(c.y).toBeGreaterThanOrEqual(0)
    expect(c.y + c.height).toBeLessThanOrEqual(size.height)
    // Every level is in view without scrolling.
    for (const each of await level(page).all()) {
      const found = await box(each)
      expect(found.y + found.height).toBeLessThanOrEqual(size.height)
    }
    // Nothing lies over the level, the figures or a button of the card.
    const uncovered = async (part: Locator, target = 0) => {
      const found = await part.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(r.x + Math.min(r.width / 2, 20), r.y + r.height / 2)
        return {
          over: el.contains(top) ? '' : (top?.outerHTML.slice(0, 120) ?? 'nothing'),
          // Layout size: a card scaled by a hair must not count.
          size: Math.min((el as HTMLElement).offsetWidth, (el as HTMLElement).offsetHeight),
        }
      })
      expect(found.over).toBe('')
      expect(found.size).toBeGreaterThanOrEqual(target)
    }
    // The credit folds a few seconds after the map loads, and then nothing lies over the card.
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/compact-show/)
    // Every level, with its validity and its link, without opening anything.
    for (const each of await entry(page).all()) await uncovered(each, 48)
    for (const each of await level(page).all()) await uncovered(each)
    await uncovered(card(page).locator('dt').first())
    await uncovered(details(page), 48)
    await uncovered(close(page), 48)
    await uncovered(card(page).getByRole('button', { name: 'Forecast details' }), 48)
    // Nothing of the map's chrome, nor the card's own edge, hides a line of the danger.
    const lines = line(page).locator(
      '.point-danger__text > span:visible, .point-danger__entry > span:not(.visually-hidden)',
    )
    for (const text of await lines.all()) {
      if ((await text.textContent()) !== '') await uncovered(text)
    }
    // No level, validity or scope is ever cut.
    const whole = line(page).locator(
      '.point-danger__level .danger, .point-danger__when, .point-danger__text > span:visible',
    )
    for (const text of await whole.all()) {
      const cut = await text.evaluate((el) => el.scrollWidth - el.clientWidth)
      expect(cut, (await text.textContent()) ?? '').toBeLessThanOrEqual(0)
    }
    await page.screenshot({
      path: test.info().outputPath(`card-${size.width}x${size.height}-${levels.length}.png`),
    })

    await details(page).click()
    const p = await box(panel(page))
    expect(p.x).toBeGreaterThanOrEqual(0)
    expect(p.x + p.width).toBeLessThanOrEqual(size.width)
    expect(p.y).toBeGreaterThanOrEqual(0)
    expect(p.y + p.height).toBeLessThanOrEqual(size.height)
    await page.screenshot({
      path: test.info().outputPath(`detail-${size.width}x${size.height}.png`),
    })
    await uncovered(details(page), 48)
  })
}

test('on a short screen moves the map for a point under the card, once', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone size')
  await page.setViewportSize({ width: 390, height: 664 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const held: Route[] = []
  await mockBulletin(page, { files: FILES })
  await page.route(`https://static.avalanche.report/**/${FILE}`, (route) => {
    held.push(route)
  })
  await mockSlopedDem(page, { bands: BANDS })
  await page.goto(`/#12/${NORTH[1].toFixed(4)}/${NORTH[0].toFixed(4)}`)
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
  const map = await box(page.locator('.map'))
  // Low on the screen, where the card is about to be.
  await page.mouse.click(map.x + map.width - 60, map.y + map.height - 150)
  await expect(line(page)).toBeVisible()
  const clear = async () => {
    const point = await box(page.locator('.readout__mark'))
    return (await box(card(page))).y - (point.y + point.height / 2)
  }
  await expect.poll(clear).toBeGreaterThan(0)
  const where = () => page.evaluate(() => window.__ubacMap?.getCenter().toArray())
  const before = await where()
  await expect.poll(() => held.length).toBe(1)
  await held[0]?.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: bulletin() })
  await expect(level(page)).toHaveText(['3 Considerable'])
  expect(await where()).toEqual(before)
})

test('says there is more below where the card cannot hold it all', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone size')
  // Shorter than any phone, so that it must scroll.
  await page.setViewportSize({ width: 320, height: 480 })
  await open(page, SOUTH, { [FILE]: SPLIT, [RATINGS]: ratings(4) })
  await expect(level(page)).toHaveCount(2)
  const more = card(page).getByText('More below')
  await expect(more).toBeVisible()
  const fixed = async () => [
    await box(card(page).locator('.readout__figures')),
    await box(close(page)),
  ]
  await atRest(page)
  const before = await fixed()
  // The first level is in view from the start.
  const first = await box(level(page).first())
  expect(first.y + first.height).toBeLessThanOrEqual(480)
  await card(page).getByRole('button', { name: 'Copy coordinates' }).scrollIntoViewIfNeeded()
  await expect(more).toBeHidden()
  expect(await fixed()).toEqual(before)
})

test('matches the visual baseline', async ({ page }) => {
  await open(page, SOUTH)
  await expect(level(page)).toHaveText(['3 Considerable'])
  await atRest(page)
  await expect(line(page)).toHaveScreenshot('line.png', {
    stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
  })
})
