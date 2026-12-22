import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import {
  card,
  DAY,
  drawnAt,
  HASH,
  legend,
  mockBulletin,
  REGIONS,
  type Region,
  recordedRatings,
  tapRegion,
} from './bulletin-mock'
import { pickView, viewList, viewPicker } from './map-views'

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))
const FORBIDDEN = /\bsafe|segur|sense risc|risk.free|recommended|\beasy\b|good conditions/i

async function open(page: Page, hash = HASH) {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** Opens the view and waits until the map has drawn its regions. */
async function openAvalanche(page: Page) {
  await open(page)
  await pickView(page, 'Avalanche')
  await expect
    .poll(async () => (await drawnAt(page, 'ES-CT-RF')).layers.length, { timeout: 60_000 })
    .toBeGreaterThan(0)
}

const rgb = (red: number, green: number) => `rgba(${red},${green},0,1)`
const SCALE = { 1: 'rgba(204,255,102,1)', 2: rgb(255, 255), 3: rgb(255, 153), 4: rgb(255, 0) }

test.describe('avalanche view', () => {
  test.setTimeout(90_000)

  test('keeps an open line above the regions, whichever came first', async ({ page }) => {
    await mockBulletin(page)
    const above = () =>
      page.evaluate(() => {
        const order = window.__ubacMap?.getLayersOrder() ?? []
        const line = order.findIndex((id) => id.startsWith('ubac-track'))
        return line > order.findLastIndex((id) => id.startsWith('ubac-bulletin'))
      })
    const addLine = () =>
      page.locator('input[type=file]').setInputFiles({
        name: 'line.gpx',
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(
          '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.51" lon="0.82"/>' +
            '<trkpt lat="42.54" lon="0.86"/></trkseg></trk></gpx>',
        ),
      })
    await openAvalanche(page)
    await addLine()
    await expect(page.locator('.track-panel')).toBeVisible()
    await expect.poll(above).toBe(true)
    // The line first, then the view.
    await pickView(page, 'Relief')
    await pickView(page, 'Avalanche')
    await expect
      .poll(async () => (await drawnAt(page, 'ES-CT-RF')).layers.length)
      .toBeGreaterThan(0)
    await expect.poll(above).toBe(true)
  })

  test('asks for no bulletin until the view is picked, and stops showing it after', async ({
    page,
  }) => {
    const asked = await mockBulletin(page)
    await open(page)
    await viewPicker(page).click()
    await expect(viewList(page).getByRole('button', { name: 'Avalanche' })).toBeVisible()
    await page.keyboard.press('Escape')
    await pickView(page, 'Slope')
    expect(asked).toEqual([])
    await pickView(page, 'Avalanche')
    await expect(legend(page)).toBeVisible()
    await expect.poll(() => asked).toContain(`${DAY}.ratings.json`)
    // No file of a service until a region is opened.
    expect(asked.filter((n) => /-(ES|AD|FR|CH|IT|AT)/.test(n.slice(10)))).toEqual([])
    await pickView(page, 'Relief')
    await expect(legend(page)).toHaveCount(0)
    expect(await page.evaluate(() => Boolean(window.__ubacMap?.getSource('ubac-bulletin')))).toBe(
      false,
    )
  })

  test('paints the highest danger of the day in each region', async ({ page }) => {
    await mockBulletin(page)
    await openAvalanche(page)
    for (const [region, level] of [
      ['ES-CT-PP', 1],
      ['ES-CT-RF', 2],
      ['AD-01', 3],
      ['FR-66', 4],
    ] as [Region, 1 | 2 | 3 | 4][]) {
      await expect.poll(async () => (await drawnAt(page, region)).colour).toBe(SCALE[level])
      expect((await drawnAt(page, region)).layers).not.toContain('ubac-bulletin-none')
    }
  })

  test('the legend has the day, the five words, the two notes and the link', async ({ page }) => {
    await mockBulletin(page)
    await openAvalanche(page)
    const box = legend(page)
    await expect(box).toContainText('22 Dec')
    await expect(box.getByRole('listitem')).toHaveText([
      /5\s*Very high/,
      /4\s*High/,
      /3\s*Considerable/,
      /2\s*Moderate/,
      /1\s*Low/,
      /No bulletin/,
    ])
    await expect(box).toContainText(
      'Highest danger of the day in each region. It can change with elevation and aspect.',
    )
    await expect(box).toContainText('Danger 1 is not zero danger.')
    await expect(box.getByRole('link', { name: 'Official bulletins' })).toHaveAttribute(
      'href',
      'https://www.avalanches.org/',
    )
    // Tomorrow's file is not there, so there is nothing to pick.
    await expect(box.getByRole('radio')).toHaveCount(0)
  })

  test('hatches a region the day says nothing usable about (SC-002)', async ({ page }) => {
    const ratings = recordedRatings()
    delete ratings.maxDangerRatings['ES-CT-PP']
    ratings.maxDangerRatings['ES-CT-RF'] = 9
    await mockBulletin(page, { files: { [`${DAY}.ratings.json`]: ratings } })
    await openAvalanche(page)
    await expect.poll(async () => (await drawnAt(page, 'AD-01')).colour).toBe(SCALE[3])
    for (const region of ['ES-CT-PP', 'ES-CT-RF'] as const) {
      const drawn = await drawnAt(page, region)
      expect(drawn.colour).toBeNull()
      expect(drawn.layers).toContain('ubac-bulletin-none')
    }
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('No bulletin')
  })

  for (const [name, answer, message] of [
    ['is not published', 404, 'No bulletin published for this day.'],
    ['fails', 500, 'Cannot load the bulletins.'],
    ['is not readable', '<html>', 'Cannot load the bulletins.'],
  ] as const) {
    test(`paints nothing and says so when the day ${name}`, async ({ page }) => {
      await mockBulletin(page, { files: { [`${DAY}.ratings.json`]: answer } })
      await openAvalanche(page)
      await expect(legend(page).getByRole('status')).toHaveText(message)
      for (const region of Object.keys(REGIONS) as Region[]) {
        expect((await drawnAt(page, region)).colour).toBeNull()
      }
      await expect(legend(page).getByRole('link', { name: 'Official bulletins' })).toBeVisible()
    })
  }

  test('says so when the region shapes do not arrive', async ({ page }) => {
    await mockBulletin(page, { files: { 'eaws-regions.pmtiles': 503 } })
    // The route answers the shapes before the recorded files are looked at.
    await page.route('https://static.avalanche.report/eaws-regions.pmtiles', (route) =>
      route.abort(),
    )
    await open(page)
    await pickView(page, 'Avalanche')
    await expect(legend(page).getByRole('status')).toHaveText('Cannot load the region shapes.')
  })

  test('offers tomorrow only when it is published', async ({ page }) => {
    await mockBulletin(page, {
      files: { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } },
    })
    await openAvalanche(page)
    await expect(legend(page).getByRole('radio', { name: 'Today' })).toBeChecked()
    await legend(page).getByRole('radio', { name: 'Tomorrow' }).check()
    await expect(legend(page)).toContainText('23 Dec')
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    await expect.poll(async () => (await drawnAt(page, 'AD-01')).colour).toBeNull()
  })

  test('a tap says what the bulletin of the region says', async ({ page }) => {
    await mockBulletin(page)
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-RF')
    const box = card(page)
    await expect(box.getByRole('heading', { level: 2 })).toHaveText('Ribagorçana - Vall Fosca')
    await expect(box).toContainText(/2\s*Moderate/)
    await expect(box).toContainText('Above 2000 m')
    await expect(box).toContainText('Below 2000 m')
    await expect(box).toContainText('ICGC')
    await expect(box).toContainText('Valid until 22 Dec, 23:59')
    await expect(box).toContainText('read from avalanche.report')
    await expect(box).not.toContainText('Expired')
    await expect(box.getByRole('link', { name: 'Official bulletin' })).toHaveAttribute(
      'href',
      'https://bpa.icgc.cat',
    )
    // The point readout would put a slope figure next to the danger.
    await expect(page.getByRole('region', { name: 'Point readout' })).toHaveCount(0)

    await tapRegion(page, 'AD-01')
    await expect(box).toContainText('No avalanche problems listed here.')
    await tapRegion(page, 'ES-CT-PP')
    await expect(box.getByText('Danger 1 is not zero danger.').first()).toBeInViewport()
    await tapRegion(page, 'AD-01')
    await expect(box).toContainText('Elevation not given')
    await tapRegion(page, 'ES-CT-L-01')
    await expect(box).toContainText('Persistent weak layers')
    await expect(box).toContainText('treeline')
    await tapRegion(page, 'FR-66')
    await expect(box).toContainText('Prone aspects')
    await expect(box).toContainText(/4\s*High/)
  })

  test('says a bulletin has expired', async ({ page }) => {
    await mockBulletin(page, { now: '2026-12-22T20:00:00+01:00' })
    await openAvalanche(page)
    await tapRegion(page, 'AD-01')
    await expect(card(page)).toContainText('Expired. Was valid until 22 Dec, 15:59')
  })

  test('falls back to the day summary when the bulletin cannot be read', async ({ page }) => {
    await mockBulletin(page, { files: { [`${DAY}-ES-CT.json`]: 500 } })
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('Cannot load this bulletin.')
    await expect(card(page)).toContainText(/2\s*Moderate/)
    await expect(card(page).getByRole('link', { name: 'Official bulletin' })).toBeVisible()
  })

  test('works from the keyboard', async ({ page }) => {
    await mockBulletin(page)
    await open(page, '#8/42.515/0.824')
    await pickView(page, 'Avalanche')
    await expect
      .poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour, { timeout: 60_000 })
      .toBe(SCALE[2])
    await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.824, 42.515] }))
    await page.locator('.maplibregl-canvas').focus()
    await page.keyboard.press('Enter')
    await expect(card(page)).toContainText('Ribagorçana')
    const close = card(page).getByRole('button', { name: 'Close region bulletin' })
    await expect(close).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(card(page)).toHaveCount(0)
    await expect(page.locator('.maplibregl-canvas')).toBeFocused()
  })

  test('never calls anything safe, and axe finds nothing', async ({ page }) => {
    await mockBulletin(page)
    await openAvalanche(page)
    for (const region of ['ES-CT-PP', 'ES-CT-L-01'] as const) {
      await tapRegion(page, region)
      await expect(card(page)).toContainText('Valid until')
      for (const text of [await card(page).innerText(), await page.locator('body').innerText()]) {
        expect(text).not.toMatch(FORBIDDEN)
      }
    }
    const { violations } = await new AxeBuilder({ page })
      .exclude('.maplibregl-map')
      .exclude('.compass')
      .analyze()
    expect(violations).toEqual([])
  })

  for (const [width, height] of [
    [390, 844],
    [667, 375],
    [1440, 900],
  ] as const) {
    test(`legend and card cover no control at ${width}x${height}`, async ({ page, isMobile }) => {
      test.skip(isMobile !== width < 700, 'one project per width')
      await page.setViewportSize({ width, height })
      await mockBulletin(page)
      await openAvalanche(page)
      const controls = [
        '.brand',
        '.view-picker__button',
        '.open-track',
        width < 720 ? '.search__open' : '.search__field',
        '.compass',
        '.chrome--bottom .segmented',
        '.maplibregl-ctrl-attrib',
      ]
      const covers = async (selector: string) => {
        const mine = await page.locator(selector).boundingBox()
        if (!mine) throw new Error(`${selector} is not on screen`)
        for (const other of controls) {
          const box = await page.locator(other).first().boundingBox()
          if (!box) throw new Error(`${other} is not on screen`)
          const overlap =
            mine.x < box.x + box.width &&
            box.x < mine.x + mine.width &&
            mine.y < box.y + box.height &&
            box.y < mine.y + mine.height
          expect(overlap, `${selector} covers ${other}`).toBe(false)
        }
        expect(mine.y).toBeGreaterThanOrEqual(0)
        expect(mine.y + mine.height).toBeLessThanOrEqual(height)
      }
      await covers('.legend')
      await tapRegion(page, 'ES-CT-RF')
      await expect(card(page)).toContainText('Valid until')
      await covers('.region-card')
    })
  }

  test('matches the visual baselines', async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
    await mockBulletin(page)
    await openAvalanche(page)
    const settled = () =>
      page.waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 60_000 })
    await settled()
    await expect(page).toHaveScreenshot('avalanche.png', { stylePath: screenshotCss })
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('Valid until')
    await settled()
    await expect(page).toHaveScreenshot('avalanche-card.png', { stylePath: screenshotCss })
  })
})
