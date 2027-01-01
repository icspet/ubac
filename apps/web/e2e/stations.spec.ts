import { nivoFiles } from '../../../packages/map-engine/src/stations/meteofrance'
import { FORBIDDEN } from './forbidden'
import { pickView, viewPicker } from './map-views'
import { CATALAN, FRENCH, mockStations } from './stations-mock'
import { expect, type Page, test } from './test'
import { mockWinterDem } from './winter-mock'

// The snow measured at the stations (spec 020), with invented answers.
test.use({ map: 'light' })

const NOTES = [
  'Snow depth measured at each station. It says nothing of the slopes around it, nor of stability.',
  'No station does not mean no snow.',
]
const NONE = 'No station in view has a reading from the last 48 h.'
const HASH = '#9/42.62/0.82'
const DOTS = 'ubac-stations-dots'

const legend = (page: Page) => page.getByRole('region', { name: 'Stations legend' })
const card = (page: Page) => page.getByRole('region', { name: 'Snow station' })
const status = (page: Page) => legend(page).getByRole('status')

async function open(page: Page, hash = HASH, query = '?view=stations') {
  await page.goto(`/${query}${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** The stations drawn on the map, by name. */
const drawn = (page: Page, layer = DOTS) =>
  page.evaluate((id) => {
    const map = window.__ubacMap
    if (!map?.getLayer(id)) return []
    const found = map.queryRenderedFeatures({ layers: [id] })
    return [...new Set(found.map((f) => String(f.properties.name)))].sort()
  }, layer)

const ALL = ['Lower Wood', 'TEST COL', 'Upper Lake', 'Zero Plat']

/** Where a station is in the window. */
async function placeOf(page: Page, name: string) {
  const station = [...FRENCH, ...CATALAN].find((s) => s.name.startsWith(name))
  if (!station) throw new Error(`No station ${name}`)
  return page.evaluate(
    ([lng, lat]) => {
      const map = window.__ubacMap
      if (!map) throw new Error('No map')
      const point = map.project([lng, lat])
      const box = map.getCanvas().getBoundingClientRect()
      return { x: box.x + point.x, y: box.y + point.y }
    },
    [station.lng, station.lat] as const,
  )
}

async function tap(page: Page, name: string, off = 0) {
  await expect.poll(() => drawn(page)).toContain(name)
  const { x, y } = await placeOf(page, name)
  await page.mouse.click(x, y + off)
}

test('asks neither source until the view is picked', async ({ page }) => {
  const asked = await mockStations(page)
  // Two of Meteocat, and those of Météo-France, which are two on the first days of a year.
  const once = 2 + nivoFiles(Date.now()).length
  await open(page, HASH, '')
  await viewPicker(page).click()
  await page.keyboard.press('Escape')
  expect(asked).toEqual([])
  await pickView(page, 'Stations')
  await expect.poll(() => drawn(page)).toEqual(ALL)
  expect(asked).toHaveLength(once)
  expect(page.url()).toContain('view=stations')
  await pickView(page, 'Relief')
  await expect(legend(page)).toHaveCount(0)
  expect(await drawn(page)).toEqual([])
  // Kept for 30 minutes: coming back asks nothing.
  await pickView(page, 'Stations')
  await expect.poll(() => drawn(page)).toEqual(ALL)
  expect(asked).toHaveLength(once)
})

test('sends no cookie and no page address to the sources', async ({ page }) => {
  const sent: Record<string, string>[] = []
  page.on('request', (request) => {
    if (/meteofrance|transparenciacatalunya/.test(request.url())) sent.push(request.headers())
  })
  await open(page)
  await expect.poll(() => drawn(page)).toEqual(ALL)
  expect(sent.length).toBeGreaterThan(0)
  for (const headers of sent) {
    expect(headers.referer).toBeUndefined()
    expect(headers.cookie).toBeUndefined()
  }
})

test('gives the depth of each station, and its card by a tap', async ({ page }) => {
  await open(page)
  // Each source arrives on its own: one station of each.
  await expect.poll(() => drawn(page, 'ubac-stations-depths')).toContain('Upper Lake')
  await expect.poll(() => drawn(page, 'ubac-stations-depths')).toContain('Zero Plat')
  const labels = await page.evaluate(() =>
    window.__ubacMap
      ?.queryRenderedFeatures({ layers: ['ubac-stations-depths'] })
      .map((f) => f.properties.label),
  )
  expect(labels).toContain('45 cm')
  expect(labels).toContain('0 cm')

  await tap(page, 'TEST COL', 20)
  await expect(card(page).getByRole('heading', { name: 'TEST COL' })).toBeVisible()
  await expect(card(page)).toContainText('120 cm')
  await expect(card(page)).toContainText('2000 m')
  await expect(card(page)).toContainText('30 h ago')
  await expect(card(page)).toContainText(/Measured \d+ \w+, \d\d:\d\d/)
  await expect(card(page)).toContainText('Météo-France')
  await expect(card(page)).toContainText(NOTES[0] as string)
  // The point readout stays away: no slope beside a depth (FR-007).
  await expect(page.getByRole('region', { name: 'Point readout' })).toHaveCount(0)

  await tap(page, 'Zero Plat')
  await expect(card(page)).toContainText('0 cm')
  await expect(card(page)).toContainText('Elevation unknown')

  // A tap where there is none closes it.
  const far = await placeOf(page, 'Zero Plat')
  await page.mouse.click(far.x, far.y - 60)
  await expect(card(page)).toHaveCount(0)
})

test('opens the station nearest the centre with Enter, and closes with Escape', async ({
  page,
}) => {
  await open(page, '#9/42.52/0.86')
  await expect.poll(() => drawn(page)).toContain('Lower Wood')
  const canvas = page.locator('.maplibregl-canvas')
  await canvas.focus()
  await page.keyboard.press('Enter')
  await expect(card(page).getByRole('heading', { name: 'Lower Wood' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Close snow station' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(canvas).toBeFocused()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Close snow station' }).press('Enter')
  await expect(card(page)).toHaveCount(0)
  await expect(canvas).toBeFocused()
})

test('adds a point while a line is drawn, and opens no station', async ({ page }) => {
  await open(page)
  await expect.poll(() => drawn(page)).toEqual(ALL)
  await page.getByRole('button', { name: 'Draw', exact: false }).first().click()
  await tap(page, 'Lower Wood')
  await expect(page.locator('.track-panel')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  // The panel of the line says the two sentences where it covers the legend, and only there.
  for (const note of NOTES) {
    await expect(page.getByText(note).filter({ visible: true })).toHaveCount(1)
  }
})

test('says what the numbers do and do not say, with its key and sources', async ({
  page,
  isMobile,
}) => {
  await open(page)
  await expect.poll(() => drawn(page)).toEqual(ALL)
  for (const note of NOTES) {
    await expect(legend(page).getByText(note)).toBeInViewport({ ratio: 1 })
  }
  await expect(legend(page)).toContainText('Under 24 h old')
  await expect(legend(page)).toContainText('24 to 48 h old')
  await expect(legend(page).getByRole('link', { name: 'Météo-France' })).toBeVisible()
  await expect(legend(page).getByRole('link', { name: 'Meteocat' })).toBeVisible()
  await expect(legend(page).getByRole('link', { name: 'Avalanche bulletins' })).toBeVisible()
  const credit = page.locator('.maplibregl-ctrl-attrib-inner')
  await expect(credit.getByRole('link', { name: 'Météo-France' })).toHaveCount(1)
  await expect(credit.getByRole('link', { name: 'Meteocat' })).toHaveCount(1)
  // The sheet of a phone says it further down, with no "i".
  if (!isMobile) await legend(page).getByRole('button', { name: 'Stations details' }).click()
  await expect(
    page.getByText(
      'Readings over 48 h old are not shown. Some are automatic and not checked yet: a few centimetres can be an error of the sensor.',
    ),
  ).toBeVisible()
  await expect(
    page.getByText('No stations yet from Aragon, Andorra, Switzerland, Italy or Austria.'),
  ).toBeVisible()
  expect(await page.locator('body').innerText()).not.toMatch(FORBIDDEN)
})

for (const [name, mock, shown, missing] of [
  ['Météo-France', { meteofrance: () => 503 }, ['Lower Wood', 'Upper Lake'], 'meteofrance'],
  ['Meteocat', { meteocat: () => 503 }, ['TEST COL', 'Zero Plat'], 'meteocat'],
] as const) {
  test(`keeps the other source when ${name} fails, and tries again`, async ({ page }) => {
    await mockStations(page, mock)
    await open(page)
    await expect(status(page)).toHaveText(`${name} did not load.`)
    await expect.poll(() => drawn(page)).toEqual(shown)
    await mockStations(page, {})
    await legend(page).getByRole('button', { name: 'Try again' }).click()
    await expect(status(page)).toHaveText('')
    await expect.poll(() => drawn(page), missing).toEqual(ALL)
  })
}

test('writes no number over the dot of another station, and keeps both dots', async ({ page }) => {
  const [first] = FRENCH
  if (!first) throw new Error('No station')
  // About 30 px apart at this zoom: the number of the western one would cross the eastern dot.
  await mockStations(page, {
    french: [first, { ...first, name: 'East', lng: first.lng + 0.04, altitude: 1000 }],
    catalan: [],
  })
  await open(page)
  await expect.poll(() => drawn(page)).toEqual(['East', 'TEST COL'])
  await expect.poll(() => drawn(page, 'ubac-stations-depths')).toEqual(['East'])
})

test('keeps loading, failed and no station apart', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await mockStations(page, {
    meteofrance: async () => {
      await held
      return 500
    },
    meteocat: async () => {
      await held
      return 500
    },
  })
  await open(page)
  await expect(legend(page).getByText('Loading')).toBeVisible()
  await expect(status(page)).toHaveText('')
  release()
  await expect(status(page)).toHaveText('Météo-France and Meteocat did not load.')
  await expect(legend(page).getByText('Loading')).toHaveCount(0)
})

test('keeps the readings it has when a later request fails', async ({ page }) => {
  const now = Date.parse('2027-02-10T12:00:00Z')
  await page.clock.setFixedTime(now)
  await mockStations(page, { now })
  await open(page)
  await expect.poll(() => drawn(page)).toEqual(ALL)
  await mockStations(page, { now, meteofrance: () => 503, meteocat: () => 503 })
  await page.clock.setFixedTime(now + 31 * 60_000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(status(page)).toHaveText('Météo-France and Meteocat did not load.')
  expect(await drawn(page)).toEqual(ALL)
})

test('says that no station is in view', async ({ page }) => {
  await open(page, '#9/46/10')
  await expect(status(page)).toHaveText(NONE)
  await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.82, 42.62] }))
  await expect(status(page)).toHaveText('')
})

test('takes a reading away when it passes 48 h, and its card', async ({ page }) => {
  const now = Date.parse('2027-02-10T12:00:00Z')
  await page.clock.setFixedTime(now)
  await mockStations(page, { now })
  await open(page)
  await tap(page, 'TEST COL')
  await expect(card(page)).toBeVisible()
  // 30 h old, and 18 more.
  await page.clock.setFixedTime(now + 18 * 3_600_000 + 60_000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(card(page)).toHaveCount(0)
  await expect.poll(() => drawn(page)).toEqual(['Lower Wood', 'Upper Lake'])
})

test.describe('on a small phone', { tag: '@computer-size' }, () => {
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [568, 320],
  ] as const) {
    test(`shows the sentences and every view at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await open(page)
      for (const note of NOTES) {
        await expect(legend(page).getByText(note)).toBeInViewport({ ratio: 1 })
      }
      await viewPicker(page).click()
      for (const button of await page.locator('.view-picker__option').all()) {
        await expect(button).toBeInViewport({ ratio: 1 })
      }
    })
  }
})

test('stations visual baseline', async ({ page }) => {
  const now = Date.parse('2027-02-10T12:00:00Z')
  await page.clock.setFixedTime(now)
  await mockStations(page, { now })
  // High, level ground of our own: the dots stand on it, tilted, and nothing comes from the network.
  await mockWinterDem(page, { zooms: [7, 8, 9, 10], relief: () => 1800 })
  await open(page, `${HASH}/0/45`)
  await expect.poll(() => drawn(page)).toEqual(ALL)
  await tap(page, 'Upper Lake')
  await expect(card(page)).toBeVisible()
  await page.mouse.move(0, 0)
  await page.waitForFunction(() => window.__ubacMap?.loaded())
  // The tap folds the credit: look at the lasting state.
  await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden()
  await expect(page).toHaveScreenshot('stations.png')
})
