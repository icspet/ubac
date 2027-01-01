import AxeBuilder from '@axe-core/playwright'
import { FORBIDDEN } from './forbidden'
import { showGrey } from './grey'
import { pickView, VIEWS, viewList } from './map-views'
import { ANETO_VIEW, mockDem, mockMapterhorn, ON_ICE } from './mapterhorn-mock'
import { at, mockSlopedDem, VALLEY } from './sloped-dem'
import {
  closeFilter,
  expect,
  filterPanel,
  inSheet,
  keepPicture,
  LEGEND,
  LINE,
  type Locator,
  openFilter,
  type Page,
  SHEET,
  settled,
  showTab,
  sizeTag,
  switcher,
  test,
} from './test'
import { withoutIce } from './without-ice'

test.use({ map: 'light' })

// Cards #156 and #264: the filter view, its panel and what the map paints for it.

const NOTE = 'This filter describes the shape of the ground, not the conditions.'
const FLAT = 'Flat ground can lie below slopes that avalanche.'
const LAKES = 'Lakes show as flat ground, frozen or not.'
const HASH = `/#14/${ANETO_VIEW[1]}/${ANETO_VIEW[0]}/0/0`
const NO_TILES = { loading: 0, noData: 0, failed: 0, matched: 0, unmatched: 0 }
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 740, height: 900 },
  { width: 390, height: 844 },
  { width: 390, height: 664 },
  { width: 320, height: 568 },
  { width: 844, height: 390 },
  { width: 750, height: 342 },
  { width: 721, height: 342 },
  { width: 667, height: 375 },
  { width: 568, height: 320 },
]

/** Where the filter is in the sheet of a phone held upright (spec 022), and where it is a box. */
const upright = (s: { width: number; height: number }) => s.width <= 720 && s.height > 500
const SHEETS = SIZES.filter(upright)
const BOXES = SIZES.filter((s) => !upright(s))

// With a line open a low screen has one row for the filter, over the line's panel.
// Held sideways and narrow there is no room for both, and the line's panel is put away.
const SHARED = BOXES.filter((s) => s.height <= 500 && s.width > 720)

const lineFile = (degrees: number) => ({
  name: 'line.gpx',
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from(
    `<?xml version="1.0"?><gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="${ANETO_VIEW[1]}" lon="${ANETO_VIEW[0]}"/><trkpt lat="${ANETO_VIEW[1] + degrees}" lon="${ANETO_VIEW[0] + degrees}"/></trkseg></trk></gpx>`,
  ),
})

const WARNING = 'Terrain above and beside the line can avalanche too.'
const openLine = async (page: Page, degrees = 0.004) => {
  await page.locator('input[type="file"]').setInputFiles(lineFile(degrees))
  await page.locator(LINE).waitFor({ state: 'attached', timeout: 60_000 })
}
// Four things said at once, the longest the sheet has to hold at its low height.
for (const size of SHEETS) {
  for (const line of [false, true]) {
    test(`holds every status at ${size.width}x${size.height}${line ? ' with a line' : ''}`, {
      tag: '@phone-size',
    }, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, { noData: 2, unmatched: 4 }, HASH, true, true)
      await setFilter(page)
      if (line) await openLine(page)
      // With a line its own sheet says them too.
      const sheet = page.locator(SHEET)
      // On a short screen the framing of a line zooms out past the filter: back in, where it says.
      await expect(async () => {
        await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 14 }))
        await expect(sheet.locator('.filter-status p')).toHaveCount(4, { timeout: 1_000 })
      }).toPass({ timeout: 30_000 })
      for (const said of [
        ...(await sheet.locator('.filter-status p').all()),
        sheet.getByText(NOTE),
      ]) {
        await expect(said).toBeInViewport({ ratio: 1 })
        await uncovered(said)
      }
      if (line) await expect(sheet.getByText(WARNING)).toBeInViewport({ ratio: 1 })
      await keepPicture(page, `status-${size.width}x${size.height}${line ? '-line' : ''}`)
    })
  }
}

async function open(
  page: Page,
  tiles?: Record<string, number>,
  hash = HASH,
  distant = false,
  estimate = false,
) {
  // With counts given, the panel says these and not what the map paints.
  if (tiles) {
    await page.addInitScript(
      (said) => {
        window.__ubacFilter = said
      },
      { tiles: { ...NO_TILES, ...tiles }, distant, estimate },
    )
  }
  await page.goto(hash)
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
}

/** Picking the view opens its panel. */
const enter = (page: Page) => pickView(page, 'Filter')
const close = closeFilter
/** The view on, with the panel folded. */
const setFilter = async (page: Page) => {
  await enter(page)
  await close(page)
}
const edit = (page: Page) => folded(page).getByRole('button', { name: /Edit filter/ })
const onMap = (page: Page) => page.evaluate(() => !!window.__ubacMap?.getLayer('ubac-filter'))
const panel = filterPanel
const folded = (page: Page) => page.getByRole('region', { name: 'Terrain filter' })

/** A small screen shows one condition at a time, behind tabs. */
async function showPart(page: Page, part: 'Aspect' | 'Slope' | 'Elevation') {
  const { width = 0, height = 0 } = page.viewportSize() ?? {}
  if (width > 720 && height > 500) return
  const name = new RegExp(`^${part}`)
  // The radio is under its label, which is what a finger presses.
  await panel(page)
    .locator('.filter-tabs label', { has: page.getByRole('radio', { name }) })
    .click()
  await expect(panel(page).getByRole('radio', { name })).toBeChecked()
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
})

test('is a view of its own, starts at 30 to 45 degrees and keeps what is set', async ({ page }) => {
  await open(page)
  // No button of its own in the top row.
  await expect(page.getByRole('button', { name: 'Filter terrain' })).toHaveCount(0)
  await enter(page)
  await expect(page.getByRole('button', { name: 'Map view: Filter' })).toBeVisible()
  if (!inSheet(page)) await expect(panel(page)).toBeFocused()
  // One view at a time: no other legend.
  await expect(page.locator(':is(.legend, .view-sheet:not(.view-sheet--filter))')).toHaveCount(0)
  const p = panel(page)
  await expect(p.getByText(NOTE)).toBeInViewport({ ratio: 1 })
  await expect(p.getByRole('link', { name: 'Avalanche bulletins' })).toBeInViewport({ ratio: 1 })
  await expect(p.getByRole('button', { name: 'Clear filter' })).toHaveCount(0)

  await showPart(page, 'Aspect')
  await p.getByRole('button', { name: 'N', exact: true }).click()
  await p.getByRole('button', { name: 'NE', exact: true }).focus()
  await page.keyboard.press('Space')
  await expect(p.getByRole('button', { name: 'NE', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  await showPart(page, 'Slope')
  await expect(p.getByRole('status', { name: 'slope from' })).toContainText('30°')
  await expect(p.getByRole('status', { name: 'slope to' })).toContainText('45°')
  const raise = p.getByRole('button', { name: 'Raise slope to' })
  const before = await raise.boundingBox()
  await raise.press('Enter')
  await expect(p.getByRole('status', { name: 'slope to' })).toContainText('No limit')
  await expect(raise).toHaveAttribute('aria-disabled', 'true')
  await expect(raise).toBeFocused()
  expect(await raise.boundingBox()).toEqual(before)

  await showPart(page, 'Elevation')
  await p.getByRole('button', { name: 'Raise elevation from' }).click()
  await p.getByRole('button', { name: 'Raise elevation from' }).click()
  await expect(p.getByRole('status', { name: 'elevation from' })).toContainText('2100 m')

  const chip = folded(page)
  if (inSheet(page)) await close(page)
  else {
    await page.keyboard.press('Escape')
    await expect(panel(page)).toHaveCount(0)
    await expect(edit(page)).toBeFocused()
    await expect(chip.getByRole('link')).toBeInViewport({ ratio: 1 })
  }
  await expect(chip).toContainText('N, NE, 30° and over')
  await expect(chip).toContainText('from 2100 m')
  await expect(chip.getByText(NOTE)).toBeInViewport({ ratio: 1 })
  await expect(chip.getByRole('button', { name: 'Clear filter' })).toHaveCount(0)

  for (const view of ['Relief', 'Slope', 'Elevation', 'Avalanche'] as const) {
    await pickView(page, view)
    await expect(chip).toHaveCount(0)
    await expect(panel(page)).toHaveCount(0)
    await expect.poll(() => onMap(page)).toBe(false)
  }
  await enter(page)
  if (inSheet(page)) await expect(panel(page)).toHaveAttribute('data-at', 'middle')
  else await expect(panel(page)).toBeFocused()
  await close(page)
  await expect(chip).toContainText('N, NE, 30° and over')
  await expect(chip).toContainText('from 2100 m')
})

test('comes back after a reload folded, at 30 to 45 degrees', async ({ page }) => {
  await open(page)
  await enter(page)
  await page.reload()
  await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
  await expect(folded(page)).toContainText('All aspects, 30–45°')
  if (inSheet(page)) await expect(panel(page)).toHaveAttribute('data-at', 'low')
  else await expect(panel(page)).toHaveCount(0)
})

test('paints under an opened line and the names', async ({ page }) => {
  await open(page)
  await openLine(page)
  await setFilter(page)
  await expect.poll(() => onMap(page)).toBe(true)
  const order = await page.evaluate(() => window.__ubacMap?.getLayersOrder() ?? [])
  const filter = order.indexOf('ubac-filter')
  const above = order.slice(filter + 1)
  expect(above.some((id) => id.startsWith('ubac-track'))).toBe(true)
  expect(above.some((id) => id.startsWith('peak-'))).toBe(true)
})

test('says each state of the view apart, and none without counts', async ({ page }) => {
  // The map's own counts would come and go with its tiles.
  await page.addInitScript(() => {
    window.__ubacFilter = {}
  })
  await open(page)
  await enter(page)
  await expect(panel(page).locator('.filter-status')).toHaveText('')
})

// The fixture's archive does not cover the whole view, and the panel says that too.
const PART = 'No slope data in places'

for (const [tiles, ...lines] of [
  [{ loading: 2 }, 'Loading'],
  [{ noData: 4 }, 'No slope data here yet'],
  [{ failed: 1, unmatched: 3 }, 'Part of the filter could not load', PART],
  [{ unmatched: 4 }, PART, 'Nothing in view matches this filter'],
] as const) {
  test(`says "${lines.join('" and "')}"`, async ({ page }) => {
    await open(page, tiles)
    await enter(page)
    await expect(panel(page).locator('.filter-status p')).toHaveText([...lines])
    await close(page)
    await expect(folded(page).locator('.filter-status p')).toHaveText([...lines])
  })
}

test('asks to zoom in below zoom 10', async ({ page }) => {
  await open(page, { unmatched: 1 }, `/#9/${ANETO_VIEW[1]}/${ANETO_VIEW[0]}`)
  await enter(page)
  await expect(panel(page).locator('.filter-status')).toHaveText('Zoom in to see the filter')
})

test('the point readout says the aspect', { tag: '@real-map' }, async ({ page }) => {
  await open(page)
  await page.locator('canvas.maplibregl-canvas').focus()
  await page.keyboard.press('Enter')
  const readout = page.getByRole('region', { name: 'Point readout' })
  await expect(readout.locator('dt', { hasText: 'Aspect' })).toBeVisible({ timeout: 60_000 })
  await expect(readout).toContainText(/Aspect(None|(N|NE|E|SE|S|SW|W|NW) \d+°)/)
  await expect(page.locator('[data-readout-status]')).toContainText(/Aspect .+\./)
})

// Spec 003, SC-007. What is read aloud counts as much as what is seen.
test('no text of it says or implies that a place is safe', async ({ page }) => {
  await open(page, { unmatched: 4 })
  const words = () =>
    page.evaluate(() => {
      const { body } = document
      const spoken = [...body.querySelectorAll('[aria-label], [title]')].map(
        (e) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`,
      )
      return [body.textContent, ...spoken].join(' ')
    })
  await enter(page)
  for (const part of ['Aspect', 'Slope', 'Elevation'] as const) {
    await showPart(page, part)
    if (part === 'Slope') {
      await panel(page).getByRole('button', { name: 'Flat', exact: true }).click()
      await expect(panel(page)).toContainText('Flat ground can lie below slopes that avalanche.')
    }
    expect(await words()).toContain(NOTE)
    expect(await words()).not.toMatch(FORBIDDEN)
  }
  await close(page)
  expect(await words()).toContain(NOTE)
  expect(await words()).not.toMatch(FORBIDDEN)
})

test('has no accessibility violations, open and folded', async ({ page }) => {
  await open(page, { unmatched: 4 })
  const scan = async () => {
    const { violations } = await new AxeBuilder({ page })
      .exclude('.maplibregl-map')
      .exclude('.compass')
      .analyze()
    expect(violations).toEqual([])
  }
  await enter(page)
  await scan()
  await close(page)
  await scan()
})

// A slope that falls south, 33 to 48 degrees, in the middle of one z13 tile.
const [LNG, LAT] = at(275)
const STEEP = `/#16/${LAT}/${LNG}/0/0`
const status = (page: Page) => panel(page).locator('.filter-status')

/** The canvas once it no longer changes. */
async function shot(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.__ubacMap?.once('idle', () => resolve())
        window.__ubacMap?.triggerRepaint()
      }),
  )
  // The map alone: the chrome over it changes with the filter.
  return page.locator('canvas.maplibregl-canvas').screenshot({
    style: '.app > :not(.map), .maplibregl-control-container { display: none !important; }',
  })
}

/**
 * The map with nothing on it, to compare with. The shading is drawn once more at rest: before that
 * its tiles can be missing, or leave a dark line between them.
 */
async function bareShot(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(() =>
        window.__ubacMap?.getFeatureState({ source: 'ubac-dem-hillshade', id: 0 }),
      ),
    )
    .toEqual({ redrawn: true })
  return shot(page)
}

/** Pixels that differ by more than the dithering of a repaint. */
async function differing(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(
    async (images) => {
      const [one, two] = await Promise.all(
        images.map(async (base64) => {
          const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
          const bitmap = await createImageBitmap(new Blob([bytes]))
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
          context?.drawImage(bitmap, 0, 0)
          return context?.getImageData(0, 0, bitmap.width, bitmap.height).data
        }),
      )
      let count = 0
      for (let i = 0; one && two && i < one.length; i += 4) {
        if ([0, 1, 2].some((c) => Math.abs((one[i + c] as number) - (two[i + c] as number)) > 8)) {
          count += 1
        }
      }
      return count
    },
    [a.toString('base64'), b.toString('base64')],
  )
}

/** A band a fifth of the picture high, centred `down` of the way down it. */
async function crop(page: Page, picture: Buffer, down: number) {
  const base64 = await page.evaluate(
    async ([source, at]) => {
      const bytes = Uint8Array.from(atob(source as string), (c) => c.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes]))
      const height = Math.round(bitmap.height / 5)
      const canvas = new OffscreenCanvas(bitmap.width, height)
      const top = Math.round(bitmap.height * (at as number) - height / 2)
      canvas.getContext('2d')?.drawImage(bitmap, 0, -top)
      const png = await canvas.convertToBlob({ type: 'image/png' })
      const data = new Uint8Array(await png.arrayBuffer())
      return btoa(Array.from(data, (b) => String.fromCharCode(b)).join(''))
    },
    [picture.toString('base64'), down] as const,
  )
  return Buffer.from(base64, 'base64')
}

/** Polls until the map looks like `like`, or unlike it. */
async function expectMap(page: Page, like: Buffer, same: boolean) {
  // One picture of the map can take twelve seconds on a CI runner, which draws it in software.
  const poll = expect.poll(async () => differing(page, await shot(page), like), { timeout: 60_000 })
  if (same) await poll.toBeLessThan(2000)
  else await poll.toBeGreaterThan(5000)
}

test.describe('on the map', { tag: '@real-map' }, () => {
  test.beforeEach(async ({ page }) => {
    await mockSlopedDem(page)
  })

  test('the folded filter and what it marks match the visual baseline', async ({ page }) => {
    await open(page, undefined, STEEP)
    await setFilter(page)
    await expect(folded(page).locator('.filter-status')).toHaveText('')
    await shot(page)
    // The credit folds on a timer, and the scale shows only after that.
    await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/compact-show/)
    await expect(page.locator('.map-scale')).toHaveCSS('opacity', '1')
    // Its text is read elsewhere.
    await page.addStyleTag({
      content:
        '.maplibregl-ctrl-attrib, .maplibregl-ctrl-attrib.maplibregl-compact-show { visibility: hidden; }',
    })
    await expect(page).toHaveScreenshot('filter-mark.png')
  })

  test('paints what matches, repaints with no download and goes with the view', async ({
    page,
  }) => {
    await open(page, undefined, STEEP)
    const bare = await bareShot(page)
    await setFilter(page)
    await expect(folded(page).locator('.filter-status')).toHaveText('')
    await expectMap(page, bare, false)
    const painted = await shot(page)

    await openFilter(page)
    await showPart(page, 'Aspect')
    const requests: string[] = []
    page.on('request', (request) => {
      if (/pmtiles|slope-data/.test(request.url())) requests.push(request.url())
    })
    // The ground here falls south: nothing faces north.
    await panel(page).getByRole('button', { name: 'N', exact: true }).click()
    await expect(status(page)).toHaveText('Nothing in view matches this filter')
    await panel(page).getByRole('button', { name: 'N', exact: true }).click()
    await panel(page).getByRole('button', { name: 'S', exact: true }).click()
    await expect(status(page)).toHaveText('')
    expect(requests).toEqual([])

    await close(page)
    await expectMap(page, painted, true)
    await pickView(page, 'Relief')
    await expectMap(page, bare, true)
    expect(await onMap(page)).toBe(false)
  })

  test('marks a valley floor as flat, not the slope over it, nor where there is no data', async ({
    page,
  }) => {
    await mockSlopedDem(page, { bands: VALLEY })
    const changed = async (down: number, a: Buffer, b: Buffer) =>
      differing(page, await crop(page, a, down), await crop(page, b, down))
    // Row 256: 20 degrees above the middle, the floor under it. Row 512: the floor, then no data.
    for (const [row, marked, left] of [
      [256, 0.7, 0.3],
      [512, 0.3, 0.7],
    ] as const) {
      const [lng, lat] = at(row)
      await open(page, undefined, `/#15.5/${lat}/${lng}/0/0`)
      await pickView(page, 'Relief')
      const bare = await bareShot(page)
      await enter(page)
      await showPart(page, 'Slope')
      await panel(page).getByRole('button', { name: 'Flat', exact: true }).click()
      await close(page)
      // The filter's own paint alone: where there is no data the map is grey besides.
      await showGrey(page, false)
      await expectMap(page, bare, false)
      const flat = await shot(page)
      expect(await changed(marked, flat, bare)).toBeGreaterThan(2000)
      expect(await changed(left, flat, bare)).toBeLessThan(200)
      if (row === 512) {
        await expect(folded(page).locator('.filter-status')).toHaveText('No slope data in places')
      }
      await page.evaluate(() => localStorage.clear())
      // Only the hash changes: without leaving, the page would keep the relief of the last place.
      await page.goto('about:blank')
    }
  })

  test('stays on the map while finer tiles are painted over it, and says nothing new', async ({
    page,
  }) => {
    await open(page, undefined, STEEP)
    await setFilter(page)
    // Also past the data here: what is said of the view must not change with the zoom.
    const said = folded(page).locator('.filter-status')
    await shot(page)
    const before = await said.innerText()
    const seen = await page.evaluate(async () => {
      const map = window.__ubacMap
      if (!map) throw new Error('No map')
      const canvas = map.getCanvas()
      const probe = new OffscreenCanvas(64, 64).getContext('2d', { willReadFrequently: true })
      if (!probe) throw new Error('No 2D canvas')
      /** Blue pixels of a square at the middle of the map, read as the frame is drawn. */
      const marked = () => {
        probe.drawImage(
          canvas,
          (canvas.width - 64) / 2,
          (canvas.height - 64) / 2,
          64,
          64,
          0,
          0,
          64,
          64,
        )
        const { data } = probe.getImageData(0, 0, 64, 64)
        let blue = 0
        for (let i = 0; i < data.length; i += 4) {
          if ((data[i + 2] as number) - (data[i] as number) > 30) blue += 1
        }
        return blue
      }
      const frames: number[] = []
      const finest = new Set<number>()
      map.on('render', () => frames.push(marked()))
      map.on('dataloading', (event) => {
        const { sourceId, tile } = event as {
          sourceId?: string
          tile?: { tileID: { canonical: { z: number } } }
        }
        if (sourceId === 'ubac-filter' && tile) finest.add(tile.tileID.canonical.z)
      })
      for (const zoom of [15, 16, 14, 13, 15]) {
        await new Promise<void>((resolve) => {
          map.once('idle', () => resolve())
          map.easeTo({ zoom, duration: 200 })
        })
      }
      return { bare: frames.filter((blue) => blue === 0).length, finest: Math.max(...finest) }
    })
    expect(seen).toEqual({ bare: 0, finest: 15 })
    await expect(said).toHaveText(before)
  })

  test('takes a new context when it is lost, and says when it gives up', async ({ page }) => {
    await open(page, undefined, STEEP)
    const bare = await shot(page)
    await enter(page)
    await showPart(page, 'Aspect')
    await expectMap(page, bare, false)
    await expect(status(page)).toHaveText('')
    const lose = () => page.evaluate(() => window.__ubacFilterLayer?.lose())
    const workers: unknown[] = []
    page.on('worker', (worker) => workers.push(worker))
    await lose()
    await expect.poll(() => workers.length).toBe(1)
    await expect(status(page)).toHaveText('')
    await lose()
    await expect.poll(() => workers.length).toBe(2)
    await expect(status(page)).toHaveText('')
    await lose()
    await expect(status(page)).toHaveText('The filter cannot be shown on this device')
  })

  test('says it cannot be shown with no WebGL2 in the worker', async ({ page }) => {
    await page.route('**/assets/map-worker-entry*.js', async (route) => {
      const response = await route.fetch()
      const body = `if (self.name === 'filter') OffscreenCanvas.prototype.getContext = () => null;\n${await response.text()}`
      await route.fulfill({ response, body })
    })
    await open(page, undefined, STEEP)
    await enter(page)
    await expect(status(page)).toHaveText('The filter cannot be shown on this device')
  })

  // A phone short of GPU memory: a texture that is not there reads as zeros, which is flat ground.
  const real = (method: string, patched: string) =>
    `{ const real = WebGL2RenderingContext.prototype.${method}; ` +
    `WebGL2RenderingContext.prototype.${method} = ${patched}; }`
  const noRoom = (format: number) =>
    real(
      'texImage2D',
      // Level -1 is refused: nothing is allocated, and the error is there to be read.
      `function (target, level, format, ...rest) { real.call(this, target, format === ${format} ? -1 : level, format, ...rest) }`,
    )
  for (const [what, broken] of [
    ['the elevation texture', noRoom(0x8058)],
    ['the texture of the first pass', noRoom(0x8d82)],
    ['its framebuffer', real('framebufferTexture2D', 'function () {}')],
  ] as const) {
    test(`says part could not load where there is no room for ${what}`, async ({ page }) => {
      await page.route('**/assets/map-worker-entry*.js', async (route) => {
        const response = await route.fetch()
        await route.fulfill({
          response,
          body: `if (self.name === 'filter') ${broken}\n${await response.text()}`,
        })
      })
      await open(page, undefined, STEEP)
      await enter(page)
      await expect(status(page)).toHaveText('Part of the filter could not load')
    })
  }

  // Card #331: real relief and classes of the z10 tile with the Aneto.
  const FAR = '/#10.2/42.63/0.62/0/0'
  const ESTIMATE =
    'From far out this is an estimate. Ground mixed with steeper ground is not marked.'

  test('paints from zoom 10, and says it is an estimate', async ({ page }) => {
    // Against Relief, which colours the pistes: without it, only the filter's paint differs.
    await withoutIce(page)
    await open(page, undefined, FAR)
    const bare = await bareShot(page)
    await enter(page)
    await expect(status(page)).toContainText(ESTIMATE, { timeout: 60_000 })
    await expect(status(page)).not.toContainText('Loading', { timeout: 60_000 })
    await keepPicture(page, 'far-open')
    await close(page)
    await expect(folded(page).locator('.filter-status')).toContainText(ESTIMATE)
    await expectMap(page, bare, false)
    await keepPicture(page, 'far-folded')
  })

  // Card #331: MapLibre draws the tile above one that failed, and that one is an estimate.
  test('says estimate where a failed z13 tile is covered from far out', async ({ page }) => {
    await withoutIce(page)
    await mockSlopedDem(page, { down: true, planet: true })
    const [lng, lat] = at(256)
    await open(page, undefined, `/?view=filter&slope=45-#13/${lat}/${lng}/0/0`)
    const said = folded(page).locator('.filter-status')
    await expect(said).toContainText('Part of the filter could not load', { timeout: 60_000 })
    await expect(said).toContainText('From far out this is an estimate.')
    // The tile above is what is drawn there.
    await keepPicture(page, 'failed-z13')
    const covered = await shot(page)
    await pickView(page, 'Relief')
    await expectMap(page, covered, false)
  })

  // These two compare with Relief, which colours the pistes where Filter does not.
  test('asks to zoom in for Flat from far out, and paints nothing', async ({ page }) => {
    await withoutIce(page)
    await open(page, undefined, `/?view=filter&slope=-5${FAR.slice(1)}`)
    await expect(folded(page).locator('.filter-status')).toHaveText('Zoom in to see the filter')
    const flat = await bareShot(page)
    await pickView(page, 'Relief')
    await expectMap(page, flat, true)
  })

  test('paints nothing from far out where the classes cannot be read', async ({ page }) => {
    await withoutIce(page)
    await open(page, undefined, FAR)
    const bare = await bareShot(page)
    await page.context().route('**/slope-data/**', (route) => route.fulfill({ status: 503 }))
    await setFilter(page)
    await expect(folded(page).locator('.filter-status')).toContainText(
      'Part of the filter could not load',
      { timeout: 60_000 },
    )
    // No match is painted: what is over the ground is the grey of what could not be read.
    await showGrey(page, false)
    await expectMap(page, bare, true)
  })

  test('asks to zoom in and paints nothing below zoom 10', async ({ page }) => {
    await open(page, undefined, `/#9/${LAT}/${LNG}/0/0`)
    const bare = await shot(page)
    await enter(page)
    await expect(status(page)).toHaveText('Zoom in to see the filter')
    await close(page)
    await expectMap(page, bare, true)
  })

  test('does not say nothing matches of distant ground', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a phone screen at this pitch may see near ground only')
    await open(page, undefined, `/#10.3/${LAT}/${LNG}/0/75`)
    await enter(page)
    await expect(status(page)).toContainText('Distant ground is not filtered', { timeout: 60_000 })
    await expect(status(page)).not.toContainText('Nothing in view')
  })
})

test('Flat is a toggle of the slope range, and says what flat ground does not mean', async ({
  page,
}) => {
  await open(page, { unmatched: 4 })
  await enter(page)
  const p = panel(page)
  await showPart(page, 'Aspect')
  await p.getByRole('button', { name: 'N', exact: true }).click()
  await showPart(page, 'Elevation')
  await p.getByRole('button', { name: 'Raise elevation from' }).click()
  await showPart(page, 'Slope')
  const flat = p.getByRole('button', { name: 'Flat', exact: true })
  await expect(flat).toHaveAttribute('aria-pressed', 'false')
  await expect(p.getByText(FLAT)).toBeHidden()

  await flat.click()
  await expect(flat).toHaveAttribute('aria-pressed', 'true')
  await expect(flat.locator('svg[data-filled="true"]')).toHaveCount(1)
  await expect(p.getByRole('status', { name: 'slope from' })).toContainText('Any')
  await expect(p.getByRole('status', { name: 'slope to' })).toContainText('5°')
  await expect(p.getByText(FLAT)).toBeInViewport({ ratio: 1 })
  // Behind the "i", and the warning never is.
  if (!inSheet(page)) {
    await expect(p.getByText(LAKES)).toBeHidden()
    await p.getByRole('button', { name: 'Filter details' }).click()
    await expect(p.getByText(LAKES)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(p.getByText(LAKES)).toBeHidden()
  }
  await close(page)
  await expect(folded(page)).toContainText('All aspects, under 5°')
  await expect(folded(page)).toContainText('from 2000 m')
  await expect(folded(page).getByText(FLAT)).toBeInViewport({ ratio: 1 })

  await openFilter(page)
  await showPart(page, 'Slope')
  await flat.press('Enter')
  await expect(flat).toHaveAttribute('aria-pressed', 'false')
  await expect(p.getByRole('status', { name: 'slope from' })).toContainText('30°')
  await expect(p.getByRole('status', { name: 'slope to' })).toContainText('45°')
  await expect(p.getByText(FLAT)).toBeHidden()
  await close(page)
  await expect(folded(page).getByText(FLAT)).toHaveCount(0)
})

test('Flat is pressed by a link, and the warning stays with aspects and steps', async ({
  page,
}) => {
  await open(page, { unmatched: 4 }, `/?view=filter&slope=-5${HASH.slice(1)}`)
  await openFilter(page)
  await showPart(page, 'Slope')
  const flat = panel(page).getByRole('button', { name: 'Flat', exact: true })
  await expect(flat).toHaveAttribute('aria-pressed', 'true')
  await showPart(page, 'Aspect')
  await panel(page).getByRole('button', { name: 'S', exact: true }).click()
  await showPart(page, 'Slope')
  await expect(flat).toHaveAttribute('aria-pressed', 'false')
  // Flat ground has no aspect, so nothing can match: said so, not as a search with no result.
  await expect(panel(page).locator('.filter-status p')).toHaveText([
    PART,
    'Flat ground has no aspect',
  ])
  // Still under 5 degrees only.
  await expect(panel(page).getByText(FLAT)).toBeInViewport({ ratio: 1 })
  await panel(page).getByRole('button', { name: 'Raise slope to' }).click()
  await expect(panel(page).getByText(FLAT)).toBeHidden()
  await panel(page).getByRole('button', { name: 'Lower slope to' }).click()
  await expect(panel(page).getByText(FLAT)).toBeVisible()
})

// The button stays under the finger, and the warning is whole, at every size.
for (const size of SIZES) {
  test(`keeps Flat still and the warning in view at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, { unmatched: 4 })
    await enter(page)
    await showPart(page, 'Slope')
    const p = panel(page)
    const flat = p.getByRole('button', { name: 'Flat', exact: true })
    const before = await flat.boundingBox()
    expect(before?.height).toBeGreaterThanOrEqual(48)
    await flat.click()
    await expect(flat).toHaveAttribute('aria-pressed', 'true')
    expect(await flat.boundingBox()).toEqual(before)
    await expect(flat).toBeInViewport({ ratio: 1 })
    // A wide and tall screen shows the three parts with nothing cut.
    if (size.width > 720 && size.height > 700) {
      const cut = () => p.locator('.filter-body').evaluate((b) => b.scrollHeight - b.clientHeight)
      await expect.poll(cut).toBeLessThanOrEqual(0)
    }
    const chrome = ['.view-picker__button', '.compass', '.legend']
    if (!upright(size)) {
      await expect.poll(() => spilled(page)).toEqual([])
      await clear(page, [...chrome, '.filter'], size)
      await expect(p.getByRole('link')).toBeInViewport({ ratio: 1 })
    }
    await expect(p.getByText(FLAT)).toBeInViewport({ ratio: 1 })
    await expect(p.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await uncovered(p.getByText(FLAT))
    await keepPicture(page, `flat-open-${size.width}x${size.height}`)
    await close(page)
    if (!upright(size)) await clear(page, [...chrome, '.filter'], size)
    await expect(folded(page).getByText(FLAT)).toBeInViewport({ ratio: 1 })
    await expect(folded(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await uncovered(folded(page).getByText(FLAT))
    await keepPicture(page, `flat-folded-${size.width}x${size.height}`)
  })
}

/**
 * What the open panel says or links to that does not fit whole inside it and the screen, and what
 * is printed over something else. Read where it is: nothing is scrolled into view first.
 */
function spilled(page: Page) {
  return page.locator('.filter--open').evaluate((panel) => {
    const outer = panel.getBoundingClientRect()
    const said = [
      ...panel.querySelectorAll(
        '.filter-status p, .filter-note, .filter-line-warning, .filter-flat-warning, .filter-foot a, .filter-foot button',
      ),
    ].map((element) => ({
      text: element.textContent ?? '',
      box: element.getBoundingClientRect(),
    }))
    const found: string[] = []
    if (document.querySelector('.app')?.scrollTop) found.push('the app is scrolled')
    for (const [i, { text, box }] of said.entries()) {
      if (box.bottom > Math.min(outer.bottom, innerHeight) + 0.5 || box.top < outer.top) {
        found.push(`${text} is cut`)
      }
      for (const other of said.slice(i + 1)) {
        const over =
          box.left < other.box.right - 0.5 &&
          other.box.left < box.right - 0.5 &&
          box.top < other.box.bottom - 0.5 &&
          other.box.top < box.bottom - 0.5
        if (over) found.push(`${text} is over ${other.text}`)
      }
    }
    return found
  })
}

const THREE = { noData: 2, unmatched: 4 }
/** Counts the map has from now on: the next press shows them. */
const say = (page: Page, counts: Record<string, number>, distant = false) =>
  page.evaluate((said) => Object.assign(window.__ubacFilter ?? {}, said), {
    tiles: { ...NO_TILES, ...counts },
    distant,
  })

// A phone held sideways, with all the panel can say at once.
for (const size of SIZES.filter((s) => s.height <= 500 && [568, 667, 721, 844].includes(s.width))) {
  test(`keeps four messages off the notes at ${size.width}x${size.height}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone sizes')
    await page.setViewportSize(size)
    await open(page, THREE, HASH, true, true)
    await enter(page)
    await showPart(page, 'Slope')
    await expect(panel(page).locator('.filter-status p')).toHaveCount(4)
    await expect.poll(() => spilled(page)).toEqual([])
    await panel(page).getByRole('button', { name: 'Flat', exact: true }).click()
    await expect(panel(page).getByText(FLAT)).toBeVisible()
    await expect.poll(() => spilled(page)).toEqual([])
    await keepPicture(page, `three-${size.width}x${size.height}`)
  })
}

// Buttons never move when pressed, however many messages there were and are.
for (const size of SIZES.filter((s) => [1440, 1024, 390, 320, 667, 568].includes(s.width))) {
  for (const [name, counts, distant] of [
    ['three', THREE, true],
    ['two', { noData: 1, unmatched: 3 }, false],
  ] as const) {
    test(`moves no button from ${name} messages to one at ${size.width}x${size.height}`, {
      tag: sizeTag(size.width < 1000),
    }, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, counts, HASH, distant)
      await enter(page)
      await showPart(page, 'Slope')
      const p = panel(page)
      const buttons = [
        p.getByRole('button', { name: 'Flat', exact: true }),
        p.getByRole('button', { name: 'Lower slope to' }),
        // In the sheet these two are under the words, as in every view.
        ...(upright(size)
          ? []
          : [p.getByRole('button', { name: /Copy link|Link copied/ }), p.getByRole('link')]),
        p.getByRole('button', { name: /^(Close filter panel|Change the height of the panel)$/ }),
      ]
      const boxes = () => Promise.all(buttons.map((button) => button.boundingBox()))
      const before = await boxes()
      await say(page, { loading: 1 })
      await buttons[0]?.click()
      await expect(p.locator('.filter-status')).toHaveText('Loading')
      expect(await boxes()).toEqual(before)
    })
  }
}

test('announces the flat warning once, from a link and from the steps', async ({ page }) => {
  // What a screen reader is told: text put into a status region that is already on the page.
  await page.addInitScript((warning) => {
    const told: string[] = []
    Object.assign(window, { told })
    new MutationObserver((changes) => {
      for (const { target, addedNodes } of changes) {
        if (!(target instanceof Element) || !target.closest('[role="status"]')) continue
        for (const node of addedNodes) if (node.textContent === warning) told.push(warning)
      }
    }).observe(document, { childList: true, subtree: true })
  }, FLAT)
  const told = () => page.evaluate(() => (window as unknown as { told: string[] }).told.length)
  await open(page, { unmatched: 4 }, `/?view=filter&slope=-5${HASH.slice(1)}`)
  await expect.poll(told).toBe(1)
  // Opening the panel shows it, and does not say it again.
  await openFilter(page)
  await showPart(page, 'Slope')
  await expect(panel(page).getByText(FLAT)).toBeVisible()
  expect(await told()).toBe(1)
  await panel(page).getByRole('button', { name: 'Raise slope to' }).click()
  await expect(panel(page).getByText(FLAT)).toBeHidden()
  await panel(page).getByRole('button', { name: 'Lower slope to' }).click()
  await expect.poll(told).toBe(2)
  // The button has no description of its own to read on top.
  const flat = panel(page).getByRole('button', { name: 'Flat', exact: true })
  await expect(flat).not.toHaveAttribute('aria-describedby', /./)
})

test('the open filter panel on flat ground matches the visual baseline', async ({ page }) => {
  await open(page, { matched: 1 })
  await enter(page)
  await showPart(page, 'Slope')
  await panel(page).getByRole('button', { name: 'Flat', exact: true }).click()
  await expect(panel(page).getByText(FLAT)).toBeVisible()
  await shot(page)
  await expect(panel(page)).toHaveScreenshot('filter-flat-panel.png')
})

// The narrowest and the lowest of the phones that share the screen with a line.
for (const size of [...SHEETS, ...SHARED]) {
  for (const drawn of [false, true]) {
    test(`warns on flat ground with a ${drawn ? 'drawn' : 'opened'} line at ${size.width}x${size.height}`, {
      tag: sizeTag(size.width < 1000),
    }, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, { unmatched: 4 }, `/?view=filter&slope=-5${HASH.slice(1)}`)
      if (drawn) await page.getByRole('button', { name: 'Draw', exact: true }).click()
      else await openLine(page)
      const line = page.getByRole('region', { name: drawn ? 'Drawn line' : 'Open track' })
      await expect(line).toBeAttached()
      const said = upright(size) ? page.locator(SHEET) : folded(page)
      const warning = said.getByText(FLAT)
      await expect(warning).toBeInViewport({ ratio: 1 })
      await uncovered(warning)
      if (!upright(size)) await clear(page, ['.filter', '.track-panel', '.compass'], size)
      if (upright(size)) await expect(said.getByText(NOTE)).toBeInViewport({ ratio: 1 })
      else if (await line.isVisible()) {
        await expect(line.getByText(NOTE)).toBeInViewport({ ratio: 1 })
      }
      await keepPicture(page, `flat-line-${size.width}x${size.height}-${drawn}`)
    })
  }
}

// Raised, the sheet covers the panel of a line, and a small screen has no room for all it says.
for (const size of SHEETS) {
  test(`every warning of the raised sheet can be read at ${size.width}x${size.height}`, {
    tag: '@phone-size',
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(
      page,
      { noData: 2, unmatched: 4 },
      `/?view=filter&slope=-5${HASH.slice(1)}`,
      true,
      true,
    )
    await openLine(page)
    await page.evaluate((at) => window.__ubacMap?.jumpTo({ center: at, zoom: 12 }), ON_ICE)
    await showTab(page, 'view')
    const sheet = panel(page)
    await expect(sheet.locator('.glacier-note')).toBeVisible()
    await openFilter(page)
    await expect(sheet.getByText(WARNING)).toBeVisible()
    await settled(page.locator(SHEET))
    const texts = [
      sheet.getByText(WARNING),
      sheet.getByText(NOTE),
      sheet.getByText(FLAT),
      sheet.locator('.glacier-note'),
      sheet.getByRole('link', { name: 'Avalanche bulletins' }),
    ]
    // At the middle height nothing scrolls, so the warnings are all on the screen.
    if ((await sheet.getAttribute('data-at')) === 'middle') {
      for (const text of texts.slice(0, 4)) await expect(text).toBeInViewport({ ratio: 1 })
      await page.getByRole('button', { name: 'Change the height of the panel' }).press('ArrowUp')
    }
    await expect(sheet).toHaveAttribute('data-at', 'full')
    await settled(page.locator(SHEET))
    for (const text of texts) {
      // Scrolled as a finger does, only where that scrolls.
      await text.evaluate((element) => {
        const box = element.closest('[data-tight]')
          ? element.closest('.view-sheet__all')
          : element.closest('.view-sheet__body')
        const tabs = document.querySelector<HTMLElement>('.sheet-tabs')?.offsetHeight ?? 0
        if (box && getComputedStyle(box).overflowY === 'auto')
          box.scrollTop += element.getBoundingClientRect().bottom - innerHeight + tabs + 24
      })
      await expect(text).toBeInViewport({ ratio: 1 })
      await uncovered(text)
    }
    await keepPicture(page, `raised-${size.width}x${size.height}`)
  })
}

/** The text is not under something else, at its first and last line. */
async function uncovered(text: Locator) {
  await expect
    .poll(() =>
      text.evaluate((element) => {
        // By lines: within a paragraph the words can start in the middle of one.
        const lines = [...element.getClientRects()]
        return lines
          .flatMap(({ left, right, top, bottom }) => [
            [left + 2, top + 4],
            [(left + right) / 2, (top + bottom) / 2],
            [left + 2, bottom - 4],
          ])
          .every(([x, y]) => element.contains(document.elementFromPoint(x as number, y as number)))
      }),
    )
    .toBe(true)
}

/** Asserts the filter covers no control and is covered by none, and all of it is on screen. */
async function clear(page: Page, selectors: string[], size: { width: number; height: number }) {
  const found = []
  for (const selector of selectors) {
    const element = page.locator(selector)
    if (!(await element.isVisible())) continue
    const box = await element.boundingBox()
    if (box) found.push({ selector, ...box })
  }
  // Only the filter's own: what the rest of the chrome does among itself is other specs' matter.
  for (const a of found.filter(({ selector }) => selector.startsWith('.filter'))) {
    expect(a.x, a.selector).toBeGreaterThanOrEqual(0)
    expect(a.y, a.selector).toBeGreaterThanOrEqual(0)
    expect(a.x + a.width, a.selector).toBeLessThanOrEqual(size.width)
    expect(a.y + a.height, a.selector).toBeLessThanOrEqual(size.height)
    for (const b of found) {
      if (a.selector === b.selector) continue
      const covered =
        a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
      expect.soft(covered, JSON.stringify([a, b])).toBe(false)
    }
  }
}

for (const size of BOXES) {
  test(`covers nothing at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, { unmatched: 4 })
    const chrome = [
      '.view-picker__button',
      '.draw-line',
      '.open-track',
      size.width > 720 ? '.search__field' : '.search__open',
      '.compass',
      '.maplibregl-ctrl-attrib-button',
      LEGEND,
      ...switcher(size.width),
    ]
    await enter(page)
    await clear(page, [...chrome, '.filter'], size)
    const inPanel = panel(page)
    // The whole rose, not a half of it behind the edge of the sheet.
    const rose = await inPanel.locator('.filter-rose').boundingBox()
    const body = await inPanel.locator('.filter-body').boundingBox()
    if (!rose || !body) throw new Error('the rose is not on screen')
    expect(rose.y + rose.height).toBeLessThanOrEqual(body.y + body.height + 1)
    await expect(inPanel.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await expect(inPanel.getByRole('link')).toBeInViewport({ ratio: 1 })
    await inPanel.getByRole('button', { name: 'Close filter panel' }).click()
    await clear(page, [...chrome, '.filter'], size)
    await expect(folded(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await expect(folded(page).getByRole('link')).toBeInViewport({ ratio: 1 })
  })
}

for (const size of SHARED) {
  test(`shares the screen with a line at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    // How small the folded filter is with nothing to warn of: three lines of messages at most.
    await withoutIce(page)
    const { chip } = await shareWithLine(page, size)
    expect((await chip.boundingBox())?.height).toBeLessThan(53)
    await keepPicture(page, `line-${size.width}x${size.height}`)
  })
}

// The crevasse warning makes the folded filter taller, and it stays readable.
for (const size of SHARED) {
  test(`shares the screen with a line near ice at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    const { chip, line } = await shareWithLine(page, size)
    // The line frames the map by the size of the screen: the ice is brought into view.
    await page.evaluate((at) => window.__ubacMap?.jumpTo({ center: at, zoom: 12 }), ON_ICE)
    const warning = chip.locator('.filter-glacier')
    await expect(warning).toHaveText(/^Glacier/)
    // Its first line, without scrolling it.
    await expect
      .poll(() =>
        warning.evaluate((el) => {
          const box = el.getBoundingClientRect()
          const line = Number.parseFloat(getComputedStyle(el).lineHeight)
          const top = document.elementFromPoint(box.x + 4, box.y + line / 2)
          return el.scrollTop === 0 && el.clientHeight >= line && el.contains(top)
        }),
      )
      .toBe(true)
    // Cut, it shows half a line, so that it does not read as ended; whole, it shows all.
    const shown = await warning.evaluate((el) => ({
      cut: el.scrollHeight - el.clientHeight > 1,
      lines: el.clientHeight / Number.parseFloat(getComputedStyle(el).lineHeight),
    }))
    if (shown.cut) expect(shown.lines % 1).toBeCloseTo(0.5, 1)
    // The warning takes height: what was clear without it still is, and the rest is a scroll away.
    await clear(page, ['.filter', '.track-panel', '.compass'], size)
    await expect(edit(page)).toBeInViewport({ ratio: 1 })
    await expect(chip.getByRole('link')).toBeInViewport({ ratio: 1 })
    await line.getByText(NOTE).scrollIntoViewIfNeeded()
    await expect(line.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await warning.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    expect(
      await warning.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
    ).toBeLessThanOrEqual(1)
    await warning.evaluate((el) => el.scrollTo(0, 0))
    await keepPicture(page, `line-ice-${size.width}x${size.height}`)
  })
}

/** A folded filter and a line: neither covers the other, and what each must show is in view. */
async function shareWithLine(page: Page, size: { width: number; height: number }) {
  await open(page, { unmatched: 4 })
  await enter(page)
  await close(page)
  await page.locator('input[type="file"]').setInputFiles(lineFile(0.004))
  const line = page.getByRole('region', { name: 'Open track' })
  await expect(line).toBeVisible({ timeout: 60_000 })
  await clear(page, ['.filter', '.track-panel', '.compass'], size)
  const chip = folded(page)
  await expect(edit(page)).toBeInViewport({ ratio: 1 })
  await expect(chip.getByRole('link')).toBeInViewport({ ratio: 1 })
  await expect(chip.locator('.filter-note')).toBeHidden()
  await expect(line.getByText(NOTE)).toBeInViewport({ ratio: 1 })
  return { chip, line }
}

// Drawing takes the compass row, and the folded filter stays usable.
for (const size of SHARED) {
  test(`shares the screen with a drawn line at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, { unmatched: 4 })
    await enter(page)
    await close(page)
    await page.getByRole('button', { name: 'Draw', exact: true }).click()
    const line = page.getByRole('region', { name: 'Drawn line' })
    await expect(line).toBeVisible()
    await clear(page, ['.filter', '.track-panel', '.compass'], size)
    await expect(edit(page)).toBeInViewport({ ratio: 1 })
    await expect(line.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await keepPicture(page, `draw-${size.width}x${size.height}`)
  })
}

// The list of views drops over the folded filter, and on a phone over the open sheet.
for (const size of SIZES.filter((s) => [1440, 390, 320].includes(s.width))) {
  test(`keeps the list of views on top of the filter at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, { unmatched: 4 })
    const onTop = async () => {
      await page.getByRole('button', { name: /^Map view/ }).click()
      // The views and the contour lines.
      await expect(page.locator('.view-picker__option')).toHaveCount(VIEWS.length + 1)
      // Nothing else is over the middle of an option. No trial click: CI draws too slowly for one.
      await expect
        .poll(() =>
          page.locator('.view-picker__option').evaluateAll(
            (options) =>
              options.filter((option) => {
                const { x, y, width, height } = option.getBoundingClientRect()
                return !option.contains(document.elementFromPoint(x + width / 2, y + height / 2))
              }).length,
          ),
        )
        .toBe(0)
      await page.keyboard.press('Escape')
    }
    await enter(page)
    await onTop()
    await close(page)
    await onTop()
  })
}

// On a low screen the credit opens where the folded filter is.
for (const size of BOXES.filter((s) => s.height <= 500)) {
  test(`keeps the open credit off the folded filter at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 1000),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await open(page, { unmatched: 4 })
    await enter(page)
    await close(page)
    const credit = page.locator('.maplibregl-ctrl-attrib')
    const info = page.locator('.maplibregl-ctrl-attrib-button')
    // It folds by itself a few seconds after loading, which this run may have passed.
    if (!(await credit.getAttribute('class'))?.includes('compact-show')) await info.click()
    await expect(credit).toHaveClass(/maplibregl-compact-show/)
    await clear(page, ['.filter', '.maplibregl-ctrl-attrib'], size)
    await expect(info).toBeInViewport({ ratio: 1 })
    await info.click({ trial: true })
  })
}

// Held sideways and narrow there is no room for the line's panel and the filter both.
for (const size of [
  { width: 667, height: 375 },
  { width: 568, height: 320 },
]) {
  const name = `${size.width}x${size.height}`

  test(`keeps the line's warning with the filter at ${name}`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone sizes')
    await page.setViewportSize(size)
    await open(page, { unmatched: 4 }, HASH, true)
    await setFilter(page)
    await openLine(page)
    const chip = folded(page)
    await expect(chip.getByText(WARNING)).toBeInViewport({ ratio: 1 })
    await expect(chip.getByText(NOTE)).toBeInViewport({ ratio: 1 })
    await expect(edit(page)).toBeInViewport({ ratio: 1 })
    await expect(chip.getByRole('link')).toBeInViewport({ ratio: 1 })
    const credit = page.locator('.maplibregl-ctrl-attrib')
    if (!(await credit.getAttribute('class'))?.includes('compact-show')) {
      await page.locator('.maplibregl-ctrl-attrib-button').click()
    }
    await clear(page, ['.filter', '.maplibregl-ctrl-attrib'], size)
    const info = await page.locator('.maplibregl-ctrl-attrib-button').boundingBox()
    // Over the zone switcher, which a phone does not have: there it is the foot of the screen.
    const zones = switcher(size.width)[0]
    const foot = zones ? (await page.locator(zones).boundingBox())?.y : size.height
    expect((info?.y ?? 0) + (info?.height ?? 0)).toBeLessThanOrEqual(foot ?? 0)
    await clear(
      page,
      [
        '.filter',
        '.view-picker__button',
        '.draw-line',
        '.search__open',
        '.search__field',
        '.compass',
        ...switcher(size.width),
      ],
      size,
    )
    await keepPicture(page, `gpx-${name}`)
  })

  test(`puts the filter aside while drawing at ${name}`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone sizes')
    await page.setViewportSize(size)
    await open(page)
    await setFilter(page)
    await expect.poll(() => onMap(page)).toBe(true)
    const draw = page.getByRole('button', { name: 'Draw', exact: true })
    await draw.click()
    const line = page.getByRole('region', { name: 'Drawn line' })
    await expect(line.getByText(WARNING)).toBeInViewport({ ratio: 1 })
    await expect(line.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 })

    /** Grey relief with nothing marked: nothing may say that the filter is what is shown. */
    const aside = async () => {
      await expect(page.getByRole('button', { name: 'Map view: Relief' })).toBeVisible()
      await expect(folded(page)).toHaveCount(0)
      await expect(panel(page)).toHaveCount(0)
      await expect.poll(() => onMap(page)).toBe(false)
    }
    await aside()
    await page.getByRole('button', { name: /^Map view/ }).click()
    const option = viewList(page).getByRole('button', { name: 'Filter', exact: true })
    await expect(option).toHaveAttribute('aria-disabled', 'true')
    // Playwright does not press what says it is disabled; a finger does.
    await option.click({ force: true })
    await page.keyboard.press('Escape')
    await aside()
    await keepPicture(page, `drawing-${name}`)

    const back = async () => {
      await expect(page.getByRole('button', { name: 'Map view: Filter' })).toBeVisible()
      await showTab(page, 'view')
      await expect(folded(page)).toContainText('30–45°')
      if (!inSheet(page)) await expect(panel(page)).toHaveCount(0)
      else await expect(panel(page)).toHaveAttribute('data-at', 'low')
      await expect.poll(() => onMap(page)).toBe(true)
    }
    await line.getByRole('button', { name: 'Done' }).click()
    await back()
    await expect(draw).toBeFocused()

    // Turned upright while drawing there is room again, and turned back there is not. A panel
    // open upright does not come back by itself.
    await draw.click()
    await aside()
    await page.setViewportSize({ width: size.height, height: size.width })
    await back()
    await openFilter(page)
    // The smallest phone has no room for the middle height with the warnings of a line.
    await expect(panel(page)).toHaveAttribute('data-at', /middle|full/)
    await page.setViewportSize(size)
    await aside()
    await line.getByRole('button', { name: 'Done' }).click()
    await back()
    await expect(draw).toBeFocused()
  })
}

test('says the line warning in the open panel, which covers the line', async ({ page }) => {
  await open(page)
  await openLine(page)
  await enter(page)
  await expect(panel(page).getByText(WARNING)).toBeInViewport({ ratio: 1 })
  await expect(panel(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
})

test('says the filter could not be loaded when its worker does not arrive', async ({ page }) => {
  await page.route(/map-worker-entry/, (route) => route.abort())
  await open(page)
  await enter(page)
  await expect(panel(page)).toContainText('The filter could not be loaded')
})
