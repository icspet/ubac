import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import {
  card,
  DAY,
  drawnAt,
  HASH,
  legend,
  mockBulletin,
  REGIONS,
  type Region,
  recordedBulletin,
  recordedRatings,
  tapRegion,
} from './bulletin-mock'
import { FORBIDDEN } from './forbidden'
import { pickView, stretchRevealLimit, viewList, viewPicker } from './map-views'
import {
  atDesk,
  deskBar,
  expect,
  frameDrawn,
  inSheet,
  LEGEND,
  LINE,
  lowerSheet,
  openGpx,
  type Page,
  raise,
  showTab,
  sizeTag,
  test,
} from './test'
import { withoutIce } from './without-ice'

test.use({ map: 'real' })

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))

const GPX =
  '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.51" lon="0.82"/>' +
  '<trkpt lat="42.54" lon="0.86"/></trkseg></trk></gpx>'

async function open(page: Page, hash = HASH) {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** Opens the view and waits until the map has drawn its regions. */
/** A phone has the days higher up than its low height. */
async function pickDay(page: Page, name: 'Today' | 'Tomorrow') {
  await raise(page)
  await page.getByRole('radio', { name }).check()
}

async function openAvalanche(page: Page) {
  await open(page)
  await pickView(page, 'Avalanche')
  await expect
    .poll(async () => (await drawnAt(page, 'ES-CT-RF')).layers.length, { timeout: 60_000 })
    .toBeGreaterThan(0)
}

/**
 * The app also checks once a minute. Without that timer, what a test sees after `comeBack` comes
 * from the tab being looked at again. After `mockBulletin`, whose clock replaces the timers.
 */
const stopMinuteCheck = (page: Page) =>
  page.addInitScript(() => {
    const set = window.setInterval.bind(window)
    window.setInterval = ((run: TimerHandler, ms?: number, ...rest: unknown[]) =>
      ms === 60_000 ? 0 : set(run, ms, ...rest)) as typeof window.setInterval
  })

/** The tab is looked at again at another time. */
async function comeBack(page: Page, at: string) {
  await page.clock.setFixedTime(new Date(at))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
}

const rgb = (red: number, green: number) => `rgba(${red},${green},0,1)`
const SCALE = { 1: 'rgba(204,255,102,1)', 2: rgb(255, 255), 3: rgb(255, 153), 4: rgb(255, 0) }

/** The credit is empty until its sources load, and folds a few seconds after the map does. */
async function creditFolded(page: Page, source = 'avalanche.report') {
  const text = page.locator('.maplibregl-ctrl-attrib-inner')
  await expect(text).toContainText(source, { timeout: 30_000 })
  await expect(text).toBeHidden({ timeout: 30_000 })
}

test.describe('avalanche view', () => {
  test('keeps an open line above the regions, whichever came first', async ({ page }) => {
    await mockBulletin(page)
    const above = () =>
      page.evaluate(() => {
        const order = window.__ubacMap?.getLayersOrder() ?? []
        const line = order.findIndex((id) => id.startsWith('ubac-track'))
        return line > order.findLastIndex((id) => id.startsWith('ubac-bulletin'))
      })
    const addLine = () =>
      openGpx(page, {
        name: 'line.gpx',
        mimeType: 'application/gpx+xml',
        buffer: Buffer.from(GPX),
      })
    await openAvalanche(page)
    await addLine()
    await expect(page.locator(LINE)).toBeVisible()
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
    // The layers stay, hidden, so that coming back costs less. Hidden, they answer no tap.
    const visible = () =>
      page.evaluate(() =>
        (window.__ubacMap?.getLayersOrder() ?? []).filter(
          (id) =>
            id.startsWith('ubac-bulletin') &&
            window.__ubacMap?.getLayoutProperty(id, 'visibility') !== 'none',
        ),
      )
    expect(await visible()).toEqual([])
    const before = asked.length
    await page.locator('.maplibregl-canvas').click({ position: { x: 200, y: 200 } })
    await expect(card(page)).toHaveCount(0)
    await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [6.87, 45.88], zoom: 9 }))
    await page.waitForFunction(() => window.__ubacMap?.areTilesLoaded())
    expect(asked.slice(before)).toEqual([])
    await pickView(page, 'Avalanche')
    await expect.poll(async () => (await visible()).length).toBeGreaterThan(0)
  })

  test('hatches the ground between two regions, and gives it no level', async ({ page }) => {
    await mockBulletin(page)
    await openAvalanche(page)
    // By Andorra, where its map, the French and the Catalan leave 2.7 km² to none of the three.
    const found = () =>
      page.evaluate(() => {
        const map = window.__ubacMap
        if (!map) return []
        map.jumpTo({ center: [1.8273, 42.4792], zoom: 12, pitch: 0, bearing: 0 })
        return map
          .queryRenderedFeatures(map.project([1.8273, 42.4792]))
          .map((f) => f.layer.id)
          .filter((id) => id.startsWith('ubac-bulletin'))
      })
    await expect.poll(found).toEqual(['ubac-bulletin-gap'])
    await page.waitForFunction(() => !window.__ubacMap?.isMoving())
    const map = await page.locator('.map').boundingBox()
    if (!map) throw new Error('map has no box')
    await page.mouse.click(map.x + map.width / 2, map.y + map.height / 2)
    await expect(card(page)).toHaveCount(0)
  })

  test('paints a strip between two regions by the second service that has it', async ({ page }) => {
    const { maxDangerRatings } = recordedRatings()
    await mockBulletin(page, {
      files: {
        [`${DAY}.ratings.json`]: {
          maxDangerRatings: { ...maxDangerRatings, 'IT-MeteoMont-06-4': 3 },
        },
      },
    })
    await openAvalanche(page)
    const found = () =>
      page.evaluate(() => {
        const map = window.__ubacMap
        if (!map) return []
        map.jumpTo({ center: [6.9258, 44.8568], zoom: 12, pitch: 0, bearing: 0 })
        return map
          .queryRenderedFeatures(map.project([6.9258, 44.8568]))
          .filter((f) => f.layer.id.startsWith('ubac-bulletin-gap'))
          .map((f) => `${f.layer.id} ${f.properties.id}`)
      })
    await expect.poll(found).toEqual(['ubac-bulletin-gap-fill IT-MeteoMont-06-4'])
  })

  test('holds the colours until the ratings and the shapes are there', async ({ page }) => {
    await mockBulletin(page)
    let release = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    await page.route(`https://static.avalanche.report/**/${DAY}.ratings.json`, async (route) => {
      await gate
      await route.fallback()
    })
    // Not `openAvalanche`: it moves the map to look for regions, and there is nothing to see yet.
    await open(page)
    await pickView(page, 'Avalanche')
    const opacity = () =>
      page.evaluate(() => window.__ubacMap?.getPaintProperty('ubac-bulletin-line', 'line-opacity'))
    await expect(legend(page).locator('.legend__loading')).toHaveText('Loading')
    release()
    await expect.poll(opacity).toBe(0.8)
    await expect(legend(page).locator('.legend__loading')).toHaveText('')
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
    if (atDesk(page)) await raise(page)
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
      if (atDesk(page)) await raise(page)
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
    await raise(page)
    await expect(legend(page).getByRole('radio', { name: 'Today' })).toBeChecked()
    await pickDay(page, 'Tomorrow')
    await expect(legend(page)).toContainText('23 Dec')
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    await expect.poll(async () => (await drawnAt(page, 'AD-01')).colour).toBeNull()
  })

  // Spec 009: the legend of one day must never stand over the colours of the other.
  test('holds the colours again from today to tomorrow', async ({ page }) => {
    await mockBulletin(page, {
      files: { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } },
    })
    await openAvalanche(page)
    await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
    await page.evaluate(() => {
      const seen: unknown[] = []
      Object.assign(window, { seen })
      window.__ubacMap?.on('render', () => {
        seen.push(window.__ubacMap?.getPaintProperty('ubac-bulletin-fill', 'fill-opacity'))
      })
    })
    await pickDay(page, 'Tomorrow')
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    const seen = () => page.evaluate(() => (window as unknown as { seen: unknown[] }).seen)
    expect(await seen()).toContain(0)
    await expect.poll(async () => (await seen()).at(-1)).not.toBe(0)
  })

  // The same rule with no time between the picks: a redraw for one day may still be on its way.
  test('never shows one day under the other when the days are switched quickly', async ({
    page,
  }) => {
    await mockBulletin(page, {
      files: { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } },
    })
    await openAvalanche(page)
    await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      const wrong: string[] = []
      let frames = 0
      Object.assign(window, { wrong, frames: () => frames })
      const colour = () => JSON.stringify(map.getPaintProperty('ubac-bulletin-fill', 'fill-color'))
      // What each day paints, taken as it stands: tomorrow has one region at 4.
      const today = colour()
      map.on('render', () => {
        if (map.getPaintProperty('ubac-bulletin-fill', 'fill-opacity') === 0) return
        frames++
        const shown = document.querySelector('.legend__day, .view-sheet__aside')?.textContent ?? ''
        const day = shown.includes('23 Dec') ? '2026-12-23' : '2026-12-22'
        const filter = JSON.stringify(map.getFilter('ubac-bulletin-fill'))
        if (!filter.includes(day)) wrong.push(`${shown}: ${filter.slice(0, 120)}`)
        if ((colour() === today) !== (day === '2026-12-22')) wrong.push(`${shown}: other colours`)
        // A source still reading would draw the last day's buckets.
        if (!map.isSourceLoaded('ubac-bulletin')) wrong.push(`${shown}: still reading`)
      })
    })
    // Picked from inside the page, one frame apart, faster than any finger.
    await page.evaluate(async () => {
      const inputs = [...document.querySelectorAll<HTMLInputElement>('.day-pick input')]
      for (const day of ['tomorrow', 'today', 'tomorrow', 'today', 'tomorrow']) {
        inputs.find((i) => i.value === day)?.click()
        await new Promise((resolve) => requestAnimationFrame(resolve))
      }
    })
    await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    const seen = () =>
      page.evaluate(() => {
        const w = window as unknown as { wrong: string[]; frames: () => number }
        return { wrong: w.wrong, frames: w.frames() }
      })
    await expect.poll(async () => (await seen()).frames).toBeGreaterThan(0)
    expect((await seen()).wrong).toEqual([])
  })

  /**
   * Holds back the worker's answers about the region tiles, as on a slow phone: MapLibre goes on
   * drawing what a tile had until the answer is let through.
   */
  const holdRegionReads = (page: Page) =>
    page.evaluate(() => {
      type Message = { type: string; data: { source: string } }
      type Send = (message: Message, ...rest: unknown[]) => Promise<unknown>
      // Not public in MapLibre: where the page hands a tile to its worker.
      const { style } = window.__ubacMap as unknown as {
        style: { dispatcher: { getReadyActor: () => object } }
      }
      const actor = Object.getPrototypeOf(style.dispatcher.getReadyActor()) as { sendAsync: Send }
      const send = actor.sendAsync
      const held: (() => void)[] = []
      let open = false
      actor.sendAsync = function (message, ...rest) {
        const answer = send.call(this, message, ...rest)
        // `LT` reads a tile and `RT` reads it again.
        const read = message.type === 'LT' || message.type === 'RT'
        if (!read || message.data.source !== 'ubac-bulletin') return answer
        return answer.then(
          (data) =>
            new Promise((resolve) => {
              if (open) resolve(data)
              else held.push(() => resolve(data))
            }),
        )
      }
      /** The oldest `count` answers, or all of them and every one after. */
      const answerReads = (count?: number) => {
        open = count === undefined
        for (const answer of held.splice(0, count ?? held.length)) answer()
      }
      Object.assign(window, { held, answerReads })
    })

  /** How many answers are held, once the worker has stopped adding to them. */
  async function heldReads(page: Page) {
    const count = () => page.evaluate(() => (window as unknown as { held: unknown[] }).held.length)
    await expect.poll(count, { timeout: 60_000 }).toBeGreaterThan(0)
    await page.waitForTimeout(1000)
    return count()
  }

  const answerReads = (page: Page, count?: number) =>
    page.evaluate(
      (n) => (window as unknown as { answerReads: (n?: number) => void }).answerReads(n),
      count,
    )

  const fillOpacity = (page: Page) =>
    page.evaluate(() => window.__ubacMap?.getPaintProperty('ubac-bulletin-fill', 'fill-opacity'))

  const TWO_DAYS = {
    files: { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } },
  }

  // MapLibre calls a source read at the first of two answers for a tile, so only one read of the
  // regions may be out at a time.
  test('says it loads until the second day has been read, after two quick changes', async ({
    page,
  }) => {
    await mockBulletin(page, TWO_DAYS)
    await openAvalanche(page)
    const loading = legend(page).locator('.legend__loading')
    await expect(loading).toHaveText('', { timeout: 60_000 })
    const today = (await drawnAt(page, 'ES-CT-RF')).colour as string
    await holdRegionReads(page)
    await pickDay(page, 'Tomorrow')
    const first = await heldReads(page)
    await pickDay(page, 'Today')
    await page.waitForTimeout(500)
    await answerReads(page, first)
    await page.waitForTimeout(500)
    await expect(loading).toHaveText('Loading')
    expect(await fillOpacity(page)).toBe(0)
    await answerReads(page)
    await expect(loading).toHaveText('', { timeout: 60_000 })
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(today)
  })

  test('says it loads when the day changes during the first read', async ({ page }) => {
    await mockBulletin(page, TWO_DAYS)
    await open(page)
    await holdRegionReads(page)
    await pickView(page, 'Avalanche')
    const first = await heldReads(page)
    await pickDay(page, 'Tomorrow')
    await page.waitForTimeout(500)
    await answerReads(page, first)
    await page.waitForTimeout(500)
    const loading = legend(page).locator('.legend__loading')
    await expect(loading).toHaveText('Loading')
    await answerReads(page)
    await expect(loading).toHaveText('', { timeout: 60_000 })
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
  })

  // There is no other day to hide yet, so the 2 s limit holds: what is there shows, said loading.
  test('says it loads when the ratings arrive during the first read', async ({ page }) => {
    await mockBulletin(page, TWO_DAYS)
    let ratings = () => {}
    const gate = new Promise<void>((resolve) => {
      ratings = resolve
    })
    await page.route(`https://static.avalanche.report/**/${DAY}.ratings.json`, async (route) => {
      await gate
      await route.fallback()
    })
    await open(page)
    await holdRegionReads(page)
    await pickView(page, 'Avalanche')
    const first = await heldReads(page)
    ratings()
    await raise(page)
    await expect(legend(page).getByRole('radio', { name: 'Tomorrow' })).toBeVisible()
    await page.waitForTimeout(500)
    await answerReads(page, first)
    await page.waitForTimeout(2500)
    const loading = legend(page).locator('.legend__loading')
    await expect(loading).toHaveText('Loading')
    expect(await fillOpacity(page)).not.toBe(0)
    await answerReads(page)
    await expect(loading).toHaveText('', { timeout: 60_000 })
    await expect
      .poll(async () => (await drawnAt(page, 'ES-CT-RF')).layers)
      .toContain('ubac-bulletin-fill')
  })

  for (const [name, act] of [
    [
      'the map is dragged',
      async (page: Page) => {
        await page.mouse.move(200, 250)
        await page.mouse.down()
        await page.mouse.move(120, 220, { steps: 5 })
        await page.mouse.up()
      },
    ],
    // Longer than the 2 s after which a view otherwise shows what it has.
    ['the redraw takes long', (page: Page) => page.waitForTimeout(3000)],
  ] as const) {
    test(`keeps the old day hidden under the new one when ${name}`, async ({ page }) => {
      await mockBulletin(page, {
        files: { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } },
      })
      await openAvalanche(page)
      const loading = legend(page).locator('.legend__loading')
      await expect(loading).toHaveText('', { timeout: 60_000 })
      await holdRegionReads(page)
      await pickDay(page, 'Tomorrow')
      await act(page)
      expect(await fillOpacity(page)).toBe(0)
      await expect(loading).toHaveText('Loading')
      await answerReads(page)
      await expect(loading).toHaveText('', { timeout: 60_000 })
      await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    })
  }

  // Leaving the view on tomorrow leaves tomorrow's colours in the tiles, and it comes back on today.
  test('keeps the day it left hidden when the view comes back', async ({ page }) => {
    await mockBulletin(page, {
      files: { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } },
    })
    await openAvalanche(page)
    const loading = legend(page).locator('.legend__loading')
    await expect(loading).toHaveText('', { timeout: 60_000 })
    const today = (await drawnAt(page, 'ES-CT-RF')).colour as string
    await pickDay(page, 'Tomorrow')
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    await expect(loading).toHaveText('', { timeout: 60_000 })
    await holdRegionReads(page)
    await pickView(page, 'Relief')
    // The ratings are asked for again, and are slow this time.
    let answer = () => {}
    const gate = new Promise<void>((resolve) => {
      answer = resolve
    })
    await page.route(`https://static.avalanche.report/**/${DAY}.ratings.json`, async (route) => {
      await gate
      await route.fallback()
    })
    await pickView(page, 'Avalanche')
    // Beside the panel of a computer.
    const x = (page.viewportSize()?.width ?? 0) - 200
    await page.mouse.move(x, 250)
    await page.mouse.down()
    await page.mouse.move(x - 80, 220, { steps: 5 })
    await page.mouse.up()
    expect(await fillOpacity(page)).toBe(0)
    await expect(loading).toHaveText('Loading')
    answer()
    await answerReads(page)
    await expect(loading).toHaveText('', { timeout: 60_000 })
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(today)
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

  test('a copy of a bulletin has its danger levels too, and its head is not text', async ({
    page,
  }) => {
    await mockBulletin(page)
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('Above 2000 m')
    const copied = await card(page).evaluate((el) => {
      const selection = getSelection()
      selection?.selectAllChildren(el)
      return selection?.toString() ?? ''
    })
    expect(copied).toMatch(/Above 2000 m:?\s*2/)
    expect(copied).toContain('Wind slab')
    // Dragged by a finger on a phone.
    expect(copied).not.toContain('Ribagorçana')
  })

  test('paints and names the higher of two official bulletins', async ({ page }) => {
    const regional = JSON.stringify(recordedBulletin('ES-CT')).replaceAll('ES-CT-RF', 'IT-34-VI-01')
    await mockBulletin(page, {
      files: {
        [`${DAY}.ratings.json`]: {
          maxDangerRatings: { 'IT-34-VI-01': 2, 'IT-MeteoMont-02-3': 3 },
        },
        [`${DAY}-IT-34.json`]: JSON.parse(regional),
      },
    })
    await open(page, '#5.9/45.69/11.2')
    await pickView(page, 'Avalanche')
    await expect.poll(async () => (await drawnAt(page, 'IT-34-VI-01')).colour).toBe(SCALE[3])
    await tapRegion(page, 'IT-34-VI-01')
    const box = card(page)
    await expect(box.locator('.region-card__headline')).toHaveText(
      /3\s*Considerable\s*Highest of Tue 22 Dec, from METEOMONT/,
    )
    await expect(box).toContainText('AINEVA Veneto: 2, Moderate. The map shows the highest.')
    // The validity read is the regional one: it must not pass for that of the level above.
    await expect(box).toContainText('AINEVA Veneto: Valid until 22 Dec, 23:59')
    await expect(box).toContainText('METEOMONT: validity not shown here.')
    await expect(box).toContainText('METEOMONT (Prealpi) covers part or all of this region: 3')
  })

  test('says a bulletin has expired', async ({ page }) => {
    await mockBulletin(page, { now: '2026-12-22T20:00:00+01:00' })
    await openAvalanche(page)
    await tapRegion(page, 'AD-01')
    await expect(card(page)).toContainText('Expired. Was valid until 22 Dec, 15:59')
  })

  test('the legend says in the afternoon that what is painted may have expired', async ({
    page,
  }) => {
    const files: Record<string, unknown> = {}
    await mockBulletin(page, { files, now: '2026-12-22T18:30:00+01:00' })
    await stopMinuteCheck(page)
    await openAvalanche(page)
    const status = legend(page).getByRole('status')
    await expect(status).toContainText('may have expired. Check the official ones.')
    files['2026-12-23.ratings.json'] = { maxDangerRatings: { 'ES-CT-RF': 4 } }
    await comeBack(page, '2026-12-22T19:30:00+01:00')
    await expect(status).toContainText('may have expired. Pick Tomorrow.')
    await pickDay(page, 'Tomorrow')
    await expect(status).toHaveText('')
  })

  test('asks for the bulletin again when it is old, with the card open', async ({ page }) => {
    const files: Record<string, unknown> = {}
    await mockBulletin(page, { files })
    await stopMinuteCheck(page)
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('Above 2000 m')
    files[`${DAY}-ES-CT.json`] = JSON.parse(
      JSON.stringify(recordedBulletin('ES-CT')).replaceAll('"2000"', '"1500"'),
    )
    await comeBack(page, '2026-12-22T14:00:00+01:00')
    await expect(card(page)).toContainText('Above 1500 m')
    await expect(card(page)).not.toContainText('2000 m')
  })

  test('keeps the day that was picked when the date changes', async ({ page }) => {
    const files: Record<string, unknown> = {
      '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } },
    }
    await mockBulletin(page, { files })
    await stopMinuteCheck(page)
    await openAvalanche(page)
    await pickDay(page, 'Tomorrow')
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
    files['2026-12-24.ratings.json'] = { maxDangerRatings: { 'ES-CT-RF': 1 } }
    await comeBack(page, '2026-12-23T08:00:00+01:00')
    await raise(page)
    await expect(legend(page).getByRole('radio', { name: 'Today' })).toBeChecked()
    await expect(legend(page)).toContainText('23 Dec')
    await expect.poll(async () => (await drawnAt(page, 'ES-CT-RF')).colour).toBe(SCALE[4])
  })

  test('falls back to the day summary when the bulletin cannot be read', async ({ page }) => {
    await mockBulletin(page, { files: { [`${DAY}-ES-CT.json`]: 500 } })
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('Cannot load this bulletin. Validity not shown here.')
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

  for (const { width, height, line, late } of [
    // The sizes views.spec.ts checks the other legends at, and a desktop.
    { width: 750, height: 342, line: false },
    { width: 721, height: 342, line: false },
    { width: 667, height: 375, line: false },
    { width: 568, height: 320, line: false },
    { width: 390, height: 844, line: true },
    { width: 1440, height: 900, line: true },
    { width: 1024, height: 768, line: true },
    { width: 740, height: 900, line: true },
    // In the afternoon the legend says more.
    { width: 568, height: 320, line: false, late: true },
    { width: 390, height: 844, line: true, late: true },
    // An iPhone 13 with the bars of Safari: the legend scrolls.
    { width: 390, height: 664, line: true, late: true },
  ] as { width: number; height: number; line: boolean; late?: boolean }[]) {
    test(`no control covers another at ${width}x${height}${late ? ' in the afternoon' : ''}`, {
      tag: ['@light-map', sizeTag(width < 1000)],
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await mockBulletin(page, late ? { now: '2026-12-22T18:30:00+01:00' } : {})
      await openAvalanche(page)
      // The credit folds a few seconds after the map loads: measure the lasting state. Open, it is
      // checked against the legend in credit.spec.ts.
      await creditFolded(page)
      if (line) {
        await openGpx(page, {
          name: 'line.gpx',
          mimeType: 'application/gpx+xml',
          buffer: Buffer.from(GPX),
        })
        await expect(page.locator(LINE)).toBeVisible()
        // With too little map left between the panel and the legend, the camera zooms all the way out.
        await expect
          .poll(() => page.evaluate(() => window.__ubacMap?.getZoom() ?? 0))
          .toBeGreaterThan(9)
        await page.waitForFunction(() => !window.__ubacMap?.isMoving())
        // The tiles recorded for these tests end before the zoom of a line.
        await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 8, pitch: 0, bearing: 0 }))
      }
      // What sits on a card follows its height when the browser next draws, late on a busy machine.
      const clear = (panel: string) => expect(() => apart(panel)).toPass()
      const apart = async (panel: string) => {
        await frameDrawn(page)
        const controls = [
          panel,
          '.view-picker__button',
          // On a computer one is in the panel and the other in the bar.
          ...(atDesk(page)
            ? deskBar(page)
            : [
                '.open-track',
                // The card of a region goes over the sheet of a phone, and the search is in it.
                ...(panel === '.region-card' && inSheet(page)
                  ? []
                  : [width > 720 ? '.search__field' : '.search__open']),
              ]),
          '.compass',
          '.maplibregl-ctrl-attrib',
          ...(line && !inSheet(page) ? ['.track-panel'] : []),
        ]
        const boxes = await Promise.all(
          controls.map(async (selector) => {
            const found = await page.locator(selector).boundingBox()
            if (!found) throw new Error(`${selector} is not on screen`)
            return { selector, ...found }
          }),
        )
        for (const [i, a] of boxes.entries()) {
          expect(a.y, a.selector).toBeGreaterThanOrEqual(0)
          expect(a.y + a.height, a.selector).toBeLessThanOrEqual(height)
          for (const b of boxes.slice(i + 1)) {
            const covered =
              a.x < b.x + b.width &&
              b.x < a.x + a.width &&
              a.y < b.y + b.height &&
              b.y < a.y + a.height
            expect(covered, JSON.stringify([a, b])).toBe(false)
          }
        }
      }
      await showTab(page, 'view')
      await clear(LEGEND)
      // The two sentences and the link are on screen without scrolling the legend.
      for (const note of ['Highest danger of the day', 'Danger 1 is not zero danger.']) {
        const text = legend(page).getByText(note)
        if (line && height < 700) await text.scrollIntoViewIfNeeded()
        await expect(text).toBeInViewport({ ratio: 1 })
      }
      // A phone held upright has the link one step up.
      await raise(page)
      // With a message to show, a very low legend scrolls to its link.
      if (late) await legend(page).getByRole('link').scrollIntoViewIfNeeded()
      await expect(legend(page).getByRole('link')).toBeInViewport({ ratio: 0.98 })
      // Down again, off the region.
      await lowerSheet(page)
      await tapRegion(page, 'ES-CT-RF')
      await expect(card(page)).toContainText('Valid until')
      await clear('.region-card')
    })
  }

  const TOMORROW = { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } }
  const dayInput = (page: Page, name: 'Today' | 'Tomorrow') =>
    legend(page).getByRole('radio', { name })
  const addLine = async (page: Page) => {
    await openGpx(page, {
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(GPX),
    })
    await expect(page.locator(LINE)).toBeVisible()
    await showTab(page, 'view')
  }
  /** Everything in the legend that can be clicked, once its way in is over. */
  const clickable = async (page: Page) => {
    await legend(page).evaluate((box) =>
      // A loading word that goes takes its animation with it.
      Promise.allSettled(box.getAnimations({ subtree: true }).map((a) => a.finished)),
    )
    // On the sheet of a phone the link is under the words, and goes where they end.
    const upright = (await page.locator('.view-sheet').count()) > 0
    return Promise.all(
      [
        dayInput(page, 'Today'),
        dayInput(page, 'Tomorrow'),
        ...(upright ? [] : [legend(page).getByRole('link', { name: 'Official bulletins' })]),
      ].map((control) => control.boundingBox()),
    )
  }
  const SIZES = [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 568, height: 320 },
    // With the panel of a line, the legend has to scroll.
    { width: 390, height: 844, line: true },
  ] as { width: number; height: number; line?: boolean }[]

  for (const { width, height, line } of SIZES) {
    const size = `${width}x${height}${line ? ' with a line' : ''}`
    test(`no button moves when the day changes in the afternoon at ${size}`, {
      tag: ['@light-map', sizeTag(width < 1000)],
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await mockBulletin(page, { files: { ...TOMORROW }, now: '2026-12-22T18:30:00+01:00' })
      await openAvalanche(page)
      if (line) await addLine(page)
      const status = legend(page).getByRole('status')
      await expect(status).toContainText('may have expired. Pick Tomorrow.')
      await expect(legend(page).locator('.legend__loading')).toHaveText('')
      await raise(page)
      const before = await clickable(page)
      await pickDay(page, 'Tomorrow')
      await expect(status).toHaveText('')
      expect(await clickable(page)).toEqual(before)
      await pickDay(page, 'Today')
      await expect(status).toContainText('may have expired')
      expect(await clickable(page)).toEqual(before)
    })

    test(`no button moves while the colours load at ${size}`, {
      tag: ['@light-map', sizeTag(width < 1000)],
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await mockBulletin(page, { files: { ...TOMORROW } })
      await stretchRevealLimit(page)
      await withoutIce(page)
      let release = () => {}
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      // The ratings arrive, and with them the two days; the shapes, and the colours, do not.
      await page.route('https://static.avalanche.report/eaws-regions.pmtiles', async (route) => {
        await gate
        await route.fallback()
      })
      await open(page)
      await pickView(page, 'Avalanche')
      if (line) await addLine(page)
      await raise(page)
      await expect(dayInput(page, 'Tomorrow')).toBeVisible()
      await expect(legend(page).locator('.legend__loading')).toHaveText('Loading')
      const before = await clickable(page)
      release()
      await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
      expect(await clickable(page)).toEqual(before)
      // The longer of the two words.
      await legend(page)
        .locator('.legend__loading')
        .evaluate((word) => {
          word.textContent = 'Incomplete'
        })
      expect(await clickable(page)).toEqual(before)
    })
  }

  test('no button moves when the notice appears on an open tab', { tag: '@light-map' }, async ({
    page,
  }) => {
    await mockBulletin(page, { files: { ...TOMORROW } })
    await stopMinuteCheck(page)
    await openAvalanche(page)
    await raise(page)
    await expect(dayInput(page, 'Tomorrow')).toBeVisible()
    await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
    const before = await clickable(page)
    await comeBack(page, '2026-12-22T18:30:00+01:00')
    await expect(legend(page).getByRole('status')).toContainText('may have expired')
    expect(await clickable(page)).toEqual(before)
  })

  test('today and tomorrow are a group, with the highlight under the day picked', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mockBulletin(page, { files: { ...TOMORROW } })
    await openAvalanche(page)
    await raise(page)
    const group = legend(page).getByRole('group', { name: 'Day' })
    const highlight = group.locator('.segmented__highlight')
    const under = async (name: 'Today' | 'Tomorrow') => {
      const [a, b] = [await highlight.boundingBox(), await dayInput(page, name).boundingBox()]
      return Math.abs((a?.x ?? 0) - (b?.x ?? 99)) + Math.abs((a?.width ?? 0) - (b?.width ?? 99))
    }
    await expect.poll(() => under('Today')).toBeLessThan(1)
    await dayInput(page, 'Today').focus()
    await page.keyboard.press('ArrowRight')
    await expect(dayInput(page, 'Tomorrow')).toBeChecked()
    // No motion asked for: it is there at once.
    expect(await under('Tomorrow')).toBeLessThan(1)
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await pickDay(page, 'Today')
    await expect.poll(() => under('Today')).toBeLessThan(1)
  })

  /** The roses of the card: the sectors each one paints. */
  const roses = (page: Page) =>
    card(page)
      .locator('.rose')
      .evaluateAll((all) =>
        all.map((rose) =>
          [...rose.querySelectorAll('[data-named="true"]')].map((p) =>
            p.getAttribute('data-aspect'),
          ),
        ),
      )

  const KEY = 'Light sectors: aspects named in the bulletin.'

  test('draws the aspects each problem names, and nothing where none is given', async ({
    page,
  }) => {
    const file = JSON.parse(JSON.stringify(recordedBulletin('ES-CT-L'))) as {
      bulletins: { avalancheProblems: { aspects?: string[] }[] }[]
    }
    const problems = file.bulletins.flatMap((b) => b.avalancheProblems)
    delete problems[1]?.aspects
    await mockBulletin(page, { files: { [`${DAY}-ES-CT-L.json`]: file } })
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-L-01')
    const rows = card(page).locator('.region-card__problems li')
    await expect(rows).toHaveCount(3)
    expect(await roses(page)).toEqual([
      ['N', 'NE', 'E', 'W', 'NW'],
      ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    ])
    await expect(rows.nth(0).locator('.rose path')).toHaveCount(8)
    await expect(rows.nth(0).locator('.rose text')).toHaveText('N')
    await expect(rows.nth(0)).toContainText('Aspects: N NE E W NW')
    await expect(rows.nth(0)).toContainText('Above 2200 m')
    await expect(rows.nth(1)).toContainText('Aspects not given')
    await expect(rows.nth(1).locator('.rose')).toHaveCount(0)
    // Once, under the heading of the problems.
    await expect(card(page).getByText(KEY)).toHaveCount(1)
    await expect(card(page).getByText(KEY)).toBeVisible()
  })

  for (const [name, aspects, drawn] of [
    ['given', ['N', 'NE'], 1],
    ['not readable', ['N', 'UP'], 0],
  ] as const) {
    test(`the aspects of the whole region, ${name}`, async ({ page }) => {
      const file = JSON.parse(JSON.stringify(recordedBulletin('FR'))) as {
        bulletins: { customData: { MeteoFrance: Record<string, unknown> } }[]
      }
      for (const b of file.bulletins) {
        b.customData.MeteoFrance.avalancheProneLocation = { aspects }
      }
      await mockBulletin(page, { files: { [`${DAY}-FR.json`]: file } })
      await openAvalanche(page)
      await tapRegion(page, 'FR-66')
      await expect(card(page)).toContainText('Danger by elevation')
      if (drawn) {
        await expect(card(page)).toContainText('Prone aspects, whole region')
        // No problem has a rose here: the line is at the region's one.
        await expect(card(page).getByText(KEY)).toHaveCount(1)
        await expect(card(page).getByText(KEY)).toBeVisible()
        await expect(card(page)).toContainText('Aspects: N NE')
      } else {
        await expect(card(page)).toContainText(
          'The prone aspects cannot be read here. Read the official bulletin.',
        )
        await expect(card(page).getByText(KEY)).toHaveCount(0)
      }
      await expect(card(page).locator('.rose')).toHaveCount(drawn)
    })
  }

  test('writes danger numbers in the brand font and asks for no weight that is not loaded', async ({
    page,
  }) => {
    await mockBulletin(page, { files: { ...TOMORROW }, now: '2026-12-22T18:30:00+01:00' })
    await openAvalanche(page)
    await tapRegion(page, 'ES-CT-L-01')
    await expect(card(page)).toContainText('Danger by elevation')
    const texts = await page.locator('#root *').evaluateAll((all) =>
      all
        .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
        .map((el) => {
          const { fontFamily, fontWeight } = getComputedStyle(el)
          return { of: el.getAttribute('class') ?? el.tagName, fontFamily, weight: +fontWeight }
        }),
    )
    const loaded = (family: string) => (family.includes('Mono') ? [500] : [400, 700, 800])
    expect(texts.filter((t) => !loaded(t.fontFamily).includes(t.weight))).toEqual([])
    const numbers = texts.filter((t) => t.of === 'danger__number')
    expect(numbers.length).toBeGreaterThan(5)
    for (const number of numbers) {
      expect(number.fontFamily).toContain('Atkinson Hyperlegible Next')
      expect(number.weight).toBe(700)
    }
  })

  test('matches the visual baselines', async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
    await mockBulletin(page)
    await openAvalanche(page)
    const settled = () =>
      page.waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 60_000 })
    await settled()
    await creditFolded(page)
    await expect(page).toHaveScreenshot('avalanche.png', { stylePath: screenshotCss })
    await tapRegion(page, 'ES-CT-RF')
    await expect(card(page)).toContainText('Valid until')
    await settled()
    await expect(page).toHaveScreenshot('avalanche-card.png', { stylePath: screenshotCss })
  })
})
