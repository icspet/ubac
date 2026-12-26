import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import type { Route } from '@playwright/test'
import { mockBulletin } from './bulletin-mock'
import { forecastResponse, type Hours, mockForecast } from './forecast-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, grown, type Locator, type Page, test } from './test'

test.use({ map: 'light' })

// Spec 012: the snow forecast on the point card. Open-Meteo is mocked (`test.ts`).

/** Exact enough that no rounded place or tile address shows these digits by chance. */
const LINK = '/?point=42.63678,0.65712#12/42.6314/0.6563'
const LEAKS = [/42[.,]636[78]/, /0[.,]657[12]/]

const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })
const line = (page: Page) => card(page).locator('.forecast')
const value = (page: Page) => card(page).locator('.forecast__value')
const details = (page: Page) => card(page).getByRole('button', { name: 'Forecast details' })
const panel = (page: Page) => line(page).locator('.info__panel')
const retry = (page: Page) => card(page).getByRole('button', { name: 'Try again' })
const close = (page: Page) => page.getByRole('button', { name: 'Close point readout' })

async function open(page: Page, url = LINK) {
  await page.goto(url)
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
}

/** Holds every answer of the forecast until `release`; the run times answer at once. */
async function holdForecast(page: Page) {
  const held: { route: Route; url: string }[] = []
  await page.route('https://api.open-meteo.com/v1/forecast?*', (route) => {
    held.push({ route, url: route.request().url() })
  })
  const release = async (values: Hours = {}, at = held.length - 1) => {
    await held[at]?.route.fulfill({ json: forecastResponse(values) })
  }
  return { held, release }
}

const asked = (page: Page) => {
  const urls: string[] = []
  page.on('request', (request) => {
    if (request.url().startsWith('https://api.open-meteo.com/v1/')) urls.push(request.url())
  })
  return urls
}

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  if (!found) throw new Error(`not on the page: ${locator}`)
  return found
}

const atRest = (page: Page) =>
  card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
  await mockDem(page)
})

test('says the new snow of the next 24 hours, with the rest in its detail', async ({ page }) => {
  await open(page)
  await expect(value(page)).toHaveText('1–4 cm')
  await expect(line(page)).toContainText('New snow, next 24 h')
  await expect(line(page)).toContainText('Forecast, not avalanche danger')
  await expect(panel(page)).toBeHidden()

  await details(page).click()
  await expect(panel(page)).toBeVisible()
  const row = (name: string) => panel(page).getByRole('row', { name })
  await expect(row('New snow').getByRole('cell')).toHaveText(['1–4 cm', '5–11 cm'])
  // ICON-EU says no rain at all, ECMWF IFS 6.9 mm in a day and 20.6 mm in three.
  await expect(row('Rain').getByRole('cell')).toHaveText(['0–7 mm', '0–21 mm'])
  // Under the 24 h column, with its model; there is none for 72 h.
  await expect(row('Highest 0 °C level').getByRole('cell')).toHaveText([/^2450 m\s*ICON-EU$/, ''])
  await expect(panel(page)).toContainText(/ICON-EU run\s*\d{1,2} \w{3,4}, \d\d:\d\d/)
  await expect(panel(page)).toContainText(/ECMWF IFS run\s*\d{1,2} \w{3,4}, \d\d:\d\d/)
  await expect(
    panel(page).getByRole('link', { name: 'Official avalanche bulletins' }),
  ).toHaveAttribute('href', 'https://www.avalanches.org/')
  for (const credit of ['Open-Meteo', 'DWD', 'ECMWF', 'CC BY 4.0']) {
    await expect(panel(page)).toContainText(credit)
  }
  // No word of the card reads as permission (constitution I).
  await expect(card(page)).not.toContainText(/\b(safe|good|great|perfect|stable)\b/i)

  // Escape closes the detail and keeps the point.
  await page.keyboard.press('Escape')
  await expect(panel(page)).toBeHidden()
  await expect(card(page)).toBeVisible()
  await expect(details(page)).toBeFocused()
})

test('keeps a real zero, under 1 cm, one model and no model apart', async ({ page }) => {
  await mockForecast(page, { snowfall_icon_eu: 0, snowfall_ecmwf_ifs: 0 })
  await open(page)
  await expect(value(page)).toHaveText('0 cm')

  await mockForecast(page, { snowfall_icon_eu: 0, snowfall_ecmwf_ifs: 0.01 })
  await page.reload()
  await expect(value(page)).toHaveText('under 1 cm')

  await mockForecast(page, { snowfall_icon_eu: null })
  await page.reload()
  await expect(value(page)).toHaveText('3–4 cm')
  await expect(line(page)).toContainText('ECMWF IFS only')

  await mockForecast(page, { snowfall_icon_eu: null, snowfall_ecmwf_ifs: null })
  await page.reload()
  await expect(value(page)).toHaveText('No data for this place')
  await expect(line(page)).not.toContainText(/\d\s*cm/)
  await details(page).click()
  await expect(panel(page).getByRole('row', { name: 'New snow' }).getByRole('cell')).toHaveText([
    'No data',
    'No data',
  ])
})

test('says when it was asked if a model gives no run time', async ({ page }) => {
  await page.route('https://api.open-meteo.com/data/**', (route) =>
    route.fulfill({ status: 503, body: 'down' }),
  )
  await open(page)
  await details(page).click()
  await expect(panel(page)).toContainText(/ICON-EU, asked\s*\d{1,2} \w{3,4}, \d\d:\d\d/)
  await expect(panel(page)).toContainText(/ECMWF IFS, asked/)
})

test('says it is loading, and then that it failed, with a way to try again', async ({ page }) => {
  const { held, release } = await holdForecast(page)
  await open(page)
  await expect(value(page)).toHaveText('Loading forecast')
  await expect(line(page)).not.toContainText(/\d\s*cm/)
  await expect.poll(() => held.length).toBe(1)
  await held[0]?.route.fulfill({ status: 503, body: 'busy' })
  await expect(value(page)).toHaveText('Forecast did not load')
  // The terrain stays in view.
  await expect(card(page).locator('dd')).toHaveCount(3)
  await expect(card(page).locator('.readout__coordinates')).toBeVisible()
  // Its fill, too: left to the browser, the button is a light grey the text cannot be read on.
  await expect(retry(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
  const { violations } = await new AxeBuilder({ page }).include('.forecast').analyze()
  expect(violations).toEqual([])

  await retry(page).click()
  await expect(value(page)).toHaveText('Loading forecast')
  await expect(close(page)).toBeFocused()
  await expect.poll(() => held.length).toBe(2)
  // No connection.
  await held[1]?.route.abort('internetdisconnected')
  await expect(value(page)).toHaveText('Forecast did not load')

  // An answer that is no forecast.
  await retry(page).click()
  await expect.poll(() => held.length).toBe(3)
  await held[2]?.route.fulfill({ json: { error: true, reason: 'no' } })
  await expect(value(page)).toHaveText('Forecast did not load')

  await retry(page).click()
  await expect.poll(() => held.length).toBe(4)
  await release()
  await expect(value(page)).toHaveText('1–4 cm')
})

test('stops waiting for an answer that does not come', async ({ page }, info) => {
  test.skip(info.project.name === 'mobile', 'one project waits out the limit')
  await holdForecast(page)
  await open(page)
  await expect(value(page)).toHaveText('Forecast did not load', { timeout: 30_000 })
})

test('shows the forecast without waiting for the run times', async ({ page }) => {
  const held: Route[] = []
  await page.route('https://api.open-meteo.com/data/**', (route) => {
    held.push(route)
  })
  await open(page)
  await expect(value(page)).toHaveText('1–4 cm')
  await details(page).click()
  await expect(panel(page)).toContainText(/ICON-EU, asked/)
  await grown(panel(page))
  const before = await box(panel(page))
  await expect.poll(() => held.length).toBe(2)
  for (const route of held) {
    const json = { last_run_initialisation_time: Math.floor(Date.now() / 1000) - 3600 }
    await route.fulfill({ json })
  }
  await expect(panel(page)).toContainText(/ICON-EU run/)
  await expect(panel(page)).toContainText(/ECMWF IFS run/)
  expect(await box(panel(page))).toEqual(before)
})

/** As after a night asleep: the time has passed and no timer has run. */
const sleep = (page: Page) => page.clock.setSystemTime(Date.now() + 31 * 60_000)

const look = (page: Page, state: 'visible' | 'hidden') =>
  page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)

test('asks again for an old forecast when the page is looked at, and not before', async ({
  page,
}) => {
  await page.clock.install()
  const { held, release } = await holdForecast(page)
  await open(page)
  await expect.poll(() => held.length).toBe(1)
  await release()
  await expect(value(page)).toHaveText('1–4 cm')

  await look(page, 'hidden')
  await page.clock.fastForward('31:00')
  expect(held).toHaveLength(1)

  await look(page, 'visible')
  // The old figure is not shown as the next 24 hours while the new one is on its way.
  await expect(value(page)).toHaveText('Loading forecast')
  await expect.poll(() => held.length).toBe(2)
  await release({ snowfall_icon_eu: 1, snowfall_ecmwf_ifs: 1 })
  await expect(value(page)).toHaveText('24 cm')
})

test('keeps the focus on the card when an old forecast cannot be asked again', async ({ page }) => {
  await page.clock.install()
  const { held, release } = await holdForecast(page)
  await open(page)
  await expect.poll(() => held.length).toBe(1)
  await release()
  await details(page).focus()
  await sleep(page)
  await look(page, 'visible')
  await expect.poll(() => held.length).toBe(2)
  await expect(close(page)).toBeFocused()
  await held[1]?.route.abort('internetdisconnected')
  await expect(value(page)).toHaveText('Forecast did not load')
  await expect(close(page)).toBeFocused()
})

test('credits its sources on the map while it is on the card, beside those of the view', async ({
  page,
}) => {
  const credit = page.locator('.maplibregl-ctrl-attrib-inner')
  await open(page, `/?view=slope&point=42.63678,0.65712#12/42.6314/0.6563`)
  // The elevation source of the slope view.
  await expect(credit).toContainText('MDT02')
  await expect(value(page)).toHaveText('1–4 cm')
  for (const source of ['Open-Meteo', 'DWD', 'ECMWF', 'MDT02', 'OpenStreetMap']) {
    await expect(credit).toContainText(source)
  }
  await close(page).click()
  await expect(credit).not.toContainText('Open-Meteo')
  await expect(credit).toContainText('MDT02')
})

test('only the newest point counts, and a place is asked for once', async ({ page }) => {
  const urls = asked(page)
  const failed: string[] = []
  page.on('requestfailed', (request) => failed.push(request.url()))
  const { held, release } = await holdForecast(page)
  await open(page)
  await expect.poll(() => held.length).toBe(1)
  // Some 3 km away, so another rounded place.
  await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.69, 42.65] }))
  await page.locator('canvas.maplibregl-canvas').focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => held.length).toBe(2)
  await expect.poll(() => failed).toContain(held[0]?.url)
  await release({ snowfall_icon_eu: 1, snowfall_ecmwf_ifs: 1 })
  await expect(value(page)).toHaveText('24 cm')

  // Closed and pinned again, the answer of half an hour is still there.
  await close(page).click()
  await page.locator('canvas.maplibregl-canvas').focus()
  await page.keyboard.press('Enter')
  await expect(value(page)).toHaveText('24 cm')
  expect(urls).toHaveLength(2)
})

test('sends the rounded place alone, with no page address and nothing stored', async ({ page }) => {
  const sent: { url: string; headers: Record<string, string> }[] = []
  const pending: Promise<void>[] = []
  page.context().on('request', (request) => {
    if (!request.url().includes('open-meteo.com')) return
    pending.push(
      request.allHeaders().then((headers) => void sent.push({ url: request.url(), headers })),
    )
  })
  // A link first, then a tap.
  await open(page)
  await expect(value(page)).toHaveText('1–4 cm')
  const at = await box(page.locator('.map'))
  await page.mouse.click(at.x + at.width / 2 + 60, at.y + at.height / 2 + 60)
  await expect(card(page).locator('.readout__coordinates')).not.toHaveText('42.63678, 0.65712')
  await expect.poll(() => sent.length).toBeGreaterThanOrEqual(3)
  await Promise.all(pending)

  for (const { url, headers } of sent) {
    expect(headers.referer, url).toBeUndefined()
    expect(headers.cookie, url).toBeUndefined()
    for (const leak of LEAKS) expect(url).not.toMatch(leak)
    const params = new URL(url).searchParams
    for (const name of ['latitude', 'longitude']) {
      const sentValue = params.get(name)
      if (sentValue !== null) expect(sentValue, url).toMatch(/^-?\d+\.\d\d$/)
    }
    const elevation = params.get('elevation')
    if (elevation !== null) expect(Number(elevation) % 50).toBe(0)
  }
  expect(sent.some((s) => s.url.includes('latitude=42.64&longitude=0.66&elevation='))).toBe(true)
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
  )
  expect(stored).not.toMatch(/meteo|snow|42\.64/i)
})

test('asks for nothing without a pinned point with an elevation', async ({ page }, info) => {
  const urls = asked(page)
  await mockBulletin(page)
  await open(page, '/#12/42.6314/0.6563')
  if (info.project.name === 'desktop') {
    const at = await box(page.locator('.map'))
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2)
    await page.mouse.move(at.x + at.width / 2 + 3, at.y + at.height / 2 + 3)
    await expect(card(page).locator('dd').first()).toBeVisible()
    await expect(line(page)).toHaveCount(0)
  }
  // Outside the data.
  await open(page, '/?point=3.00000,-150.00000#8/3/-150')
  await expect(card(page)).toContainText('No data')
  await expect(line(page)).toHaveCount(0)
  // The avalanche view.
  await open(page, '/?view=avalanche&point=42.63678,0.65712#12/42.6314/0.6563')
  await expect(page.locator('.legend')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  expect(urls).toEqual([])
  await pickView(page, 'Relief')
  await expect(card(page)).toHaveCount(0)
  expect(urls).toEqual([])
})

test('its arrival is not announced', async ({ page }) => {
  const { held, release } = await holdForecast(page)
  await open(page)
  const live = page.locator('[data-readout-status]')
  await expect(live).toHaveText(/^Elevation \d+ m\./)
  const said = await live.innerText()
  await expect.poll(() => held.length).toBe(1)
  await release()
  await expect(value(page)).toHaveText('1–4 cm')
  expect(await live.innerText()).toBe(said)
  expect(await line(page).locator('[role=status], [aria-live]').count()).toBe(0)
})

for (const size of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 844, height: 390 },
]) {
  test(`moves nothing when it arrives at ${size.width}x${size.height}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile !== size.width < 900, 'one project per size')
    await page.setViewportSize(size)
    const { held, release } = await holdForecast(page)
    await open(page, '/?point=42.63140,0.65630')
    await expect(value(page)).toHaveText('Loading forecast')
    await expect.poll(() => held.length).toBe(1)
    await atRest(page)
    const boxes = async () =>
      Promise.all(
        [card(page), card(page).locator('.readout__figures'), close(page)].map((part) => box(part)),
      )
    const before = await boxes()
    await release()
    await expect(value(page)).toHaveText('1–4 cm')
    expect(await boxes()).toEqual(before)

    // The point stays in sight and nothing lies over the buttons of the card.
    const point = await box(page.locator('.readout__mark'))
    const [x, y] = [point.x + point.width / 2, point.y + point.height / 2]
    const [c] = before
    if (!c) throw new Error('no card')
    // Held upright, the card is centred on its point, with the same room at both sides.
    if (size.width === 390) {
      const margins = [c.x, size.width - c.x - c.width]
      expect(Math.min(...margins)).toBeGreaterThanOrEqual(8)
      expect(Math.abs((margins[0] ?? 0) - (margins[1] ?? 0))).toBeLessThanOrEqual(1)
    }
    expect(x >= c.x && x <= c.x + c.width && y >= c.y && y <= c.y + c.height).toBe(false)
    expect(c.x).toBeGreaterThanOrEqual(0)
    expect(c.x + c.width).toBeLessThanOrEqual(size.width)
    expect(c.y).toBeGreaterThanOrEqual(0)
    expect(c.y + c.height).toBeLessThanOrEqual(size.height)
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/compact-show/)
    const uncovered = async (button: Locator) => {
      // Layout size: an opening detail must not count.
      const size = await button.evaluate((el) => [el.clientWidth, el.clientHeight])
      expect(Math.min(...size)).toBeGreaterThanOrEqual(48)
      const over = await button.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return el.contains(top) ? '' : (top?.outerHTML.slice(0, 120) ?? 'nothing')
      })
      expect(over).toBe('')
    }
    await uncovered(details(page))
    await uncovered(close(page))
    // Nothing of the map's chrome lies over the first figure either.
    const hidden = await card(page)
      .locator('dt')
      .first()
      .evaluate((el) => {
        const r = el.getBoundingClientRect()
        return !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    expect(hidden).toBe(false)
    await page.screenshot({ path: test.info().outputPath(`line-${size.width}.png`) })

    await details(page).click()
    await grown(panel(page))
    const p = await box(panel(page))
    await page.screenshot({ path: test.info().outputPath(`detail-${size.width}.png`) })
    expect(p.x).toBeGreaterThanOrEqual(0)
    expect(p.x + p.width).toBeLessThanOrEqual(size.width)
    expect(p.y).toBeGreaterThanOrEqual(0)
    expect(p.y + p.height).toBeLessThanOrEqual(size.height)
    // The "i" that closes it is still there to press.
    await uncovered(details(page))
    // By keyboard: a click of the mouse that opened it leaves it open.
    await details(page).press('Enter')
    await expect(panel(page)).toBeHidden()

    // The longest label, of one model alone, stays inside its row and clear of the "i".
    await page.reload()
    await expect.poll(() => held.length).toBe(2)
    await release({ snowfall_icon_eu: null })
    await expect(line(page)).toContainText('ECMWF IFS only')
    await atRest(page)
    const label = await box(card(page).locator('.forecast__label'))
    const button = await box(details(page))
    const row = await box(line(page))
    expect(label.x + label.width).toBeLessThanOrEqual(button.x)
    expect(button.x + button.width).toBeLessThanOrEqual(row.x + row.width + 0.5)
    await page.screenshot({ path: test.info().outputPath(`one-model-${size.width}.png`) })
  })
}

test('matches the visual baseline', async ({ page }) => {
  await open(page)
  await expect(value(page)).toHaveText('1–4 cm')
  await atRest(page)
  await expect(line(page)).toHaveScreenshot('line.png', {
    stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
  })
})
