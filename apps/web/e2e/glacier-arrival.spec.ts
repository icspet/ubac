import { prepareLink } from '../../../packages/map-engine/src/track/link'
import { DAY, mockBulletin } from './bulletin-mock'
import { drawnLink } from './drawn-link'
import { pickView } from './map-views'
import { ON_ICE } from './mapterhorn-mock'
import {
  closeCredit,
  closeFilter,
  expect,
  frameDrawn,
  inSheet,
  keepPicture,
  LINE,
  type Locator,
  type Page,
  SHEET,
  showCharts,
  showTab,
  sizeTag,
  test,
} from './test'
import { holdIce, withoutIce } from './without-ice'

test.use({ map: 'heights' })

// The crevasse warning comes with the tiles, whenever they arrive: it may not move a control, hide
// a link or be cut without saying so (spec 002, FR-023; constitution I).

/** Off any glacier, far enough that no tile of the ice is read before it is asked for. */
const OFF_ICE = '/#11/42.3/1.4/0/0'
const TOMORROW = { '2026-12-23.ratings.json': { maxDangerRatings: { 'ES-CT-RF': 4 } } }
const LINE_WARNING = 'Terrain above and beside the line can avalanche too.'
const GPX =
  '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.51" lon="0.82"/>' +
  '<trkpt lat="42.54" lon="0.86"/></trkseg></trk></gpx>'

interface Size {
  width: number
  height: number
  line?: boolean
}
const SIZES: Size[] = [
  { width: 844, height: 390 },
  { width: 360, height: 640 },
  { width: 375, height: 667 },
  { width: 667, height: 375 },
  { width: 568, height: 320 },
  { width: 390, height: 844 },
  { width: 390, height: 844, line: true },
]

/** The legend of whichever view is on. */
const legend = (page: Page) => page.locator(':is(.legend, .view-sheet:not([hidden]))')

const moveToIce = (page: Page) =>
  page.evaluate((at) => window.__ubacMap?.jumpTo({ center: at, zoom: 12 }), ON_ICE)

const warning = (page: Page) => legend(page).getByText(/^Glacier/)
const more = (page: Page) => legend(page).getByText('More below')

/** The controls end inside the legend's glass, and clear of the zone switcher. */
async function inPlace(page: Page, controls: Locator[]) {
  const glass = await legend(page).boundingBox()
  // A phone has no zone switcher to stay clear of.
  const zones = page.locator('.chrome--bottom .segmented')
  const switcher = (await zones.count()) ? await zones.boundingBox() : null
  if (!glass) throw new Error('the legend is not on screen')
  for (const control of controls) {
    const box = await control.boundingBox()
    if (!box) throw new Error(`${control} is not on screen`)
    expect(box.y + box.height, `${control}`).toBeLessThanOrEqual(glass.y + glass.height + 0.5)
    const under =
      !!switcher &&
      box.x < switcher.x + switcher.width &&
      switcher.x < box.x + box.width &&
      box.y < switcher.y + switcher.height &&
      switcher.y < box.y + box.height
    expect(under, `${control} is under the zone switcher`).toBe(false)
  }
}

/** Each corner of each box within a pixel of where it was. */
function unmoved(before: Awaited<ReturnType<typeof boxes>>, after: typeof before) {
  for (const [i, box] of after.entries())
    for (const side of ['x', 'y', 'width', 'height'] as const)
      expect(
        Math.abs((box?.[side] ?? Number.NaN) - (before[i]?.[side] ?? Number.NaN)),
        `${side} of control ${i}`,
      ).toBeLessThan(1.01)
}

/** Where each control is, once the legend's way in is over. */
async function boxes(page: Page, controls: Locator[]) {
  await legend(page).evaluate((box) =>
    Promise.allSettled(box.getAnimations({ subtree: true }).map((a) => a.finished)),
  )
  await frameDrawn(page)
  return Promise.all(controls.map((control) => control.boundingBox()))
}

/** Opens `view` off the ice, with the archive's next reads held. */
async function openView(page: Page, view: View, line?: boolean) {
  await page.goto(OFF_ICE)
  await page.locator('[data-map-ready]').waitFor()
  await pickView(page, view)
  if (line) {
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(GPX),
    })
    await expect(page.locator(LINE)).toBeVisible()
    await showTab(page, 'view')
  }
  const release = await holdIce(page)
  await moveToIce(page)
  return release
}

type View = 'Slope' | 'Avalanche' | 'Elevation'
const CASES: [View, Size[]][] = [
  ['Slope', SIZES],
  ['Avalanche', SIZES],
  // Five rows of figures, and the legend that is kept short, on the smallest phone.
  ['Elevation', [{ width: 320, height: 568 }]],
  ['Slope', [{ width: 320, height: 568 }]],
]

for (const [view, sizes] of CASES) {
  for (const { width, height, line } of sizes) {
    const size = `${width}x${height}${line ? ' with a line' : ''}`
    test(`the warning arrives without moving a control of ${view} at ${size}`, {
      tag: sizeTag(width < 1000),
    }, async ({ page }) => {
      // A small phone held sideways has no room for the Avalanche figures and the warning at once:
      // the whole legend scrolls there, as before. Where its controls go is a choice still to make.
      test.fixme(view === 'Avalanche' && width === 568, 'the legend is full without the warning')
      // Held at 240 px so that the located dot stays in sight, under which the link moves 31 px.
      test.fixme(view === 'Slope' && width === 320, 'the short legend has no room for the warning')
      await page.setViewportSize({ width, height })
      await mockBulletin(page, { files: { ...TOMORROW } })
      const release = await openView(page, view, line)
      // The sheet of an upright phone is anchored to the foot and grows with what it has to say, so
      // what is on it and on it stands rises. There, what stays is the top of the screen.
      const sheet = width <= 720 && height > 500
      const controls = sheet
        ? [page.getByRole('button', { name: /^Map view/ }), page.locator('.compass')]
        : view === 'Elevation'
          ? [
              legend(page).getByRole('button', { name: 'Elevation details' }),
              legend(page).locator('.legend__row').last(),
            ]
          : view === 'Slope'
            ? [
                legend(page).getByRole('button', { name: 'Slope details' }),
                legend(page).getByRole('link', { name: 'Avalanche bulletins' }),
              ]
            : [
                legend(page).getByRole('radio', { name: 'Today' }),
                legend(page).getByRole('radio', { name: 'Tomorrow' }),
                legend(page).getByRole('link', { name: 'Official bulletins' }),
              ]
      await expect(controls[0]!).toBeVisible()
      await expect(legend(page).locator('.legend__loading')).toHaveText('', { timeout: 60_000 })
      await expect(warning(page)).toHaveCount(0)
      const before = await boxes(page, controls)
      release()
      await expect(warning(page)).toHaveCount(1, { timeout: 60_000 })
      unmoved(before, await boxes(page, controls))
      if (sheet) await expect(warning(page)).toBeInViewport({ ratio: 1 })
      else await inPlace(page, controls)
      await keepPicture(page, `${view}-${size.replaceAll(' ', '-')}`)
    })
  }
}

test('a warning with no room says that it goes on, and can be read to its end', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone held sideways')
  await page.setViewportSize({ width: 568, height: 320 })
  const release = await openView(page, 'Slope')
  release()
  await expect(warning(page)).toBeVisible({ timeout: 60_000 })
  const box = legend(page).locator('.legend__scroll')
  await expect(more(page)).toBeInViewport({ ratio: 1 })
  // A keyboard reaches what scrolls.
  await expect(box).toHaveAttribute('tabindex', '0')
  await box.evaluate((el) => el.scrollTo(0, el.scrollHeight))
  await expect(more(page)).toHaveCount(0)
})

test('a warning that fits says nothing more', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a desktop has the room')
  const release = await openView(page, 'Slope')
  release()
  await expect(warning(page)).toBeVisible({ timeout: 60_000 })
  await frameDrawn(page)
  await expect(more(page)).toHaveCount(0)
  await expect(legend(page).locator('.legend__scroll')).not.toHaveAttribute('tabindex')
})

test('without ice, a legend that goes on says so and reaches its link', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'a phone held sideways')
  await page.setViewportSize({ width: 568, height: 320 })
  await withoutIce(page)
  await mockBulletin(page, { files: { ...TOMORROW }, now: `${DAY}T18:30:00+01:00` })
  await page.goto(OFF_ICE)
  await page.locator('[data-map-ready]').waitFor()
  await pickView(page, 'Avalanche')
  await expect(legend(page).getByRole('status')).toContainText('may have expired')
  await expect(more(page)).toBeInViewport({ ratio: 1 })
  const link = legend(page).getByRole('link', { name: 'Official bulletins' })
  await link.scrollIntoViewIfNeeded()
  await expect(link).toBeInViewport({ ratio: 1 })
  await link.click({ trial: true })
})

// The legend says most in the afternoon of the day of the bulletin.
for (const { width, height } of [
  { width: 844, height: 390 },
  { width: 667, height: 375 },
]) {
  test(`the official bulletins are in sight near ice in the afternoon at ${width}x${height}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'a phone held sideways')
    await page.setViewportSize({ width, height })
    await mockBulletin(page, { files: { ...TOMORROW }, now: `${DAY}T18:30:00+01:00` })
    const release = await openView(page, 'Avalanche')
    release()
    await expect(warning(page)).toHaveCount(1, { timeout: 60_000 })
    await expect(legend(page).getByRole('status')).toContainText('may have expired')
    const link = legend(page).getByRole('link', { name: 'Official bulletins' })
    await expect(link).toBeInViewport({ ratio: 1 })
    for (const note of ['Highest danger of the day', 'Danger 1 is not zero danger.'])
      await expect(legend(page).getByText(note)).toBeInViewport({ ratio: 1 })
    // Not cut by the box that scrolls, nor under anything.
    await link.click({ trial: true })
    await keepPicture(page, `bulletins-${width}x${height}`)
  })
}

// With a line open its panel covers the legend of a short upright phone: the panel says the warning
// there (#341). Said once on every phone, and read to its end.

const ON_ICE_VIEW = `/#12/${ON_ICE[1]}/${ON_ICE[0]}/0/0`
const ON_ICE_LINE =
  '<gpx version="1.1" creator="test"><trk><trkseg><trkpt lat="42.6385" lon="0.645"/>' +
  '<trkpt lat="42.645" lon="0.655"/></trkseg></trk></gpx>'
const PHONES: Size[] = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
]
const LINE_VIEWS = ['Slope', 'Relief', 'Elevation', 'Sun', 'Avalanche', 'Aerial', 'Winter'] as const

type Line =
  'opened' | 'opened with its charts' | 'being drawn' | 'drawn' | 'shared' | 'with its link box'

/** The link of the same invented line, as someone else would send it. */
const sharedLink = () =>
  prepareLink(
    {
      lines: [
        [
          [0.645, 42.6385],
          [0.655, 42.645],
        ],
      ],
      drawn: false,
      paths: false,
    },
    '/',
  )().url ?? ''

async function openLine(page: Page, line: Line) {
  if (line === 'being drawn' || line === 'drawn') {
    await page.getByRole('button', { name: 'Draw', exact: true }).click()
    const centre = page.locator('.draw-tools__centre')
    await centre.press('Enter')
    await page.evaluate(() => window.__ubacMap?.panBy([40, 30], { duration: 0 }))
    await centre.press('Enter')
    await expect(page.locator('.draw-point')).toHaveCount(2)
    if (line === 'drawn') await page.getByRole('button', { name: 'Done' }).click()
  } else if (line === 'shared') {
    await page.evaluate((link) => {
      window.location.hash = new URL(link, window.location.href).hash
    }, sharedLink())
    await expect(page.getByRole('heading', { name: 'Shared line' })).toBeVisible()
  } else {
    await page.locator('input[type=file]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(ON_ICE_LINE),
    })
    if (line === 'opened with its charts') await showCharts(page)
    if (line === 'with its link box') {
      await showCharts(page)
      await page.getByRole('button', { name: 'Copy link' }).click()
    }
  }
  // A raised sheet covers the list of views.
  if (inSheet(page) && line !== 'being drawn') await closeFilter(page)
  await expect(page.locator(LINE)).toBeVisible()
}

/** Its first line and its last can each be brought where nothing is over them. */
const readToItsEnd = (note: Locator) =>
  note.evaluate((text) => {
    let box = text.parentElement
    while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement
    const half = Number.parseFloat(getComputedStyle(text).lineHeight) / 2
    return (['top', 'bottom'] as const).map((end) => {
      if (box) {
        const by = text.getBoundingClientRect()[end] - box.getBoundingClientRect()[end]
        box.scrollTop += by
      }
      const { left, width, ...edge } = text.getBoundingClientRect().toJSON()
      const y = end === 'top' ? edge.top + half : edge.bottom - half
      return [0.1, 0.5].every((part) =>
        text.contains(document.elementFromPoint(left + width * part, y)),
      )
    })
  })

for (const { width, height } of PHONES) {
  for (const line of ['opened', 'drawn'] as const) {
    test(`the warning is read once with a line ${line} at ${width}x${height}`, {
      tag: '@light-map',
    }, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone held upright')
      await page.setViewportSize({ width, height })
      await mockBulletin(page, { files: { ...TOMORROW } })
      await page.goto(ON_ICE_VIEW)
      await page.locator('[data-map-ready]').waitFor()
      await openLine(page, line)
      for (const view of LINE_VIEWS) {
        await readsOnce(page, view)
        await keepPicture(page, `${view}`)
      }
    })
  }
}

// A shared line and the box of a link make the panel taller: it reaches the legend of taller
// narrow phones too, and Relief's from the shortest one.
const TALLER: [Line, Size, readonly (typeof LINE_VIEWS)[number][]][] = [
  ['shared', { width: 360, height: 740 }, LINE_VIEWS],
  ['with its link box', { width: 360, height: 740 }, LINE_VIEWS],
  ['shared', { width: 360, height: 601 }, ['Relief']],
]
for (const [line, { width, height }, views] of TALLER) {
  test(`the warning is read once with a line ${line} at ${width}x${height}`, {
    tag: '@light-map',
  }, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone held upright')
    await page.setViewportSize({ width, height })
    await mockBulletin(page, { files: { ...TOMORROW } })
    await page.goto(ON_ICE_VIEW)
    await page.locator('[data-map-ready]').waitFor()
    await openLine(page, line)
    for (const view of views) await readsOnce(page, view)
  })
}

// The drawn snow says its two sentences at any place, with no glacier too (spec 019, FR-002), and
// they are read without scrolling. The warnings of a drawn line that is shared are the longest.
for (const { width, height } of [
  ...PHONES,
  { width: 320, height: 501 },
  { width: 360, height: 540 },
  { width: 390, height: 664 },
  { width: 360, height: 740 },
]) {
  for (const line of ['recorded', 'drawn'] as const) {
    test(`the drawn snow and a shared ${line} line say all they must at ${width}x${height}`, {
      tag: '@light-map',
    }, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone held upright')
      await page.setViewportSize({ width, height })
      await withoutIce(page)
      const link = line === 'drawn' ? drawnLink() : sharedLink()
      await page.goto(`/?view=winter${link.slice(link.indexOf('#'))}`)
      await expect(page.getByRole('heading', { name: 'Shared line' })).toBeVisible()
      await expect(page.locator('.steep-key')).toBeVisible()
      await closeCredit(page)
      await readsWinter(page)
      await expect
        .poll(() => uncovered(page.locator('.view-sheet--line .view-sheet__peek > .legend__note')))
        .toBe(true)
      await page.getByRole('button', { name: 'Remove line' }).click({ trial: true })
      // In the tab of the view on the lowest phone, where the warnings of both leave it no map.
      await showTab(page, 'view')
      await page.locator('.maplibregl-ctrl-attrib-button').click({ trial: true })
      await keepPicture(page, 'winter')
    })
  }
}

test('the warning of the view is whole with a line on the map, without scrolling', {
  tag: '@light-map',
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone held upright')
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(ON_ICE_VIEW)
  await page.locator('[data-map-ready]').waitFor()
  await openLine(page, 'opened')
  await pickView(page, 'Slope')
  await moveToIce(page)
  await closeCredit(page)
  const note = page.locator(`${SHEET} .glacier-note p`)
  await expect(note).toHaveCount(1)
  await expect.poll(() => uncovered(note)).toBe(true)
})

for (const line of ['opened with its charts', 'being drawn'] as const) {
  for (const { width, height } of PHONES.slice(0, 2)) {
    test(`the warning is read once with a line ${line} at ${width}x${height}`, {
      tag: '@light-map',
    }, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'a phone held upright')
      await page.setViewportSize({ width, height })
      await page.goto(ON_ICE_VIEW)
      await page.locator('[data-map-ready]').waitFor()
      await openLine(page, line)
      for (const view of ['Slope', 'Elevation', 'Winter'] as const) await readsOnce(page, view)
    })
  }
}

/** Whole on screen, with nothing over the ends of its lines: read without scrolling. */
const uncovered = (text: Locator) =>
  text.evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    // Words that run on in a paragraph end a line on the space after them, which is the paragraph's.
    const inline = getComputedStyle(element).display === 'inline'
    const box = (inline && element.parentElement) || element
    return [...range.getClientRects()].every((line) =>
      [line.left + 1, line.right - 1].every((x) =>
        box.contains(document.elementFromPoint(x, line.top + line.height / 2)),
      ),
    )
  })

/** The two sentences of the drawn snow, once and without scrolling. */
async function readsWinter(page: Page) {
  const notes = page.locator('.view-notes p:visible')
  await expect(notes).toHaveCount(2)
  for (const text of await notes.all()) await expect.poll(() => uncovered(text)).toBe(true)
}

async function readsOnce(page: Page, view: (typeof LINE_VIEWS)[number]) {
  // The ice is brought back into view: the line was framed, and may have left it out.
  await pickView(page, view)
  await moveToIce(page)
  await closeCredit(page)
  const note = page.locator('.glacier-note p:visible')
  await expect(note, view).toHaveCount(1)
  await expect(note, view).toHaveText(/^Glacier.*may be out of date\.$/)
  await expect.poll(() => readToItsEnd(note), view).toEqual([true, true])
  await expect(page.locator(SHEET).getByText(LINE_WARNING), view).toBeInViewport({ ratio: 1 })
  if (view === 'Winter') await readsWinter(page)
  if (view === 'Slope')
    await expect(
      page.locator(SHEET).getByText('Slope is not avalanche danger.').first(),
    ).toBeInViewport({
      ratio: 1,
    })
}

for (const { width, height } of PHONES.slice(0, 3)) {
  test(`the warning arrives over a line without moving a control at ${width}x${height}`, {
    tag: '@light-map',
  }, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'a phone held upright')
    await page.setViewportSize({ width, height })
    const release = await openView(page, 'Slope', true)
    // The sheet grows with the warning, and what is on it goes up: the tabs and the map's do not.
    const controls = [page.locator('.sheet-tabs'), page.locator('.compass')]
    await expect(page.locator('.glacier-note')).toHaveCount(0)
    // Read until every control has a box: that of the credit's button now and then comes back empty
    // while the map is still on its way, with the button in place.
    let before: Awaited<ReturnType<typeof boxes>> = []
    await expect
      .poll(async () => {
        before = await boxes(page, controls)
        return before.every(Boolean)
      })
      .toBe(true)
    release()
    await expect(page.locator('.glacier-note p:visible')).toHaveCount(1, { timeout: 60_000 })
    unmoved(before, await boxes(page, controls))
  })
}
