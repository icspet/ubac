import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import { isMissingArchive, realErrors } from './known-errors'
import { pickView, viewPicker } from './map-views'
import {
  atDesk,
  expect,
  grown,
  inSheet,
  LEGEND,
  type Locator,
  type Page,
  SHEET,
  settled,
  showLineButtons,
  test,
} from './test'

test.use({ map: 'light' })

// Spec 004, US1: open a GPX and see its line on the terrain. Every file here is invented.

const NOTE = 'A recorded track says where someone went, not that it can be skied today.'
const NOT_GPX = 'This file is not a complete GPX.'
const NO_LINE = 'This GPX has no line in it.'
const TOO_LARGE = 'This file is too large.'

/** Recognisable values, so a leak of any of them can be searched for. */
const SECRET = {
  file: 'zzqfilename.gpx',
  name: 'ZZQSECRETNAME',
  lat: '6123457',
  lon: '6587654',
  time: '2031-07-13T07:11:13Z',
}

/** A zigzag down the north side of Aneto, inside the fixture slope tile. */
const LINE: [number, number][] = Array.from({ length: 40 }, (_, i) => [
  0.6565 + 0.003 * Math.sin(i / 4) + i * 0.00005,
  42.6315 + i * 0.00035,
])

interface GpxOptions {
  name?: string
  segments?: [number, number][][]
}

function gpx({ name = 'Saturday couloir', segments = [LINE] }: GpxOptions = {}): string {
  const points = (segment: [number, number][]) =>
    segment
      .map(
        ([lng, lat], i) =>
          `<trkpt lat="${lat.toFixed(7)}" lon="${lng.toFixed(7)}"><ele>${Math.round(3380 - 700 * Math.sqrt(i / segment.length))}</ele></trkpt>`,
      )
      .join('')
  return (
    '<?xml version="1.0"?><gpx version="1.1" creator="test">' +
    `<trk><name>${name}</name>${segments.map((s) => `<trkseg>${points(s)}</trkseg>`).join('')}` +
    '</trk></gpx>'
  )
}

const file = (text: string, name = 'descent.gpx') => ({
  name,
  mimeType: 'application/gpx+xml',
  buffer: Buffer.from(text),
})

const panel = (page: Page) => page.getByRole('region', { name: 'Open track' })
const openButton = (page: Page) => page.getByRole('button', { name: 'Open GPX' })
const alert = (page: Page) => page.getByRole('alert')

function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !isMissingArchive(msg)) problems.push(msg.text())
  })
  return problems
}

async function ready(page: Page, hash = '') {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

async function choose(page: Page, payload: ReturnType<typeof file> | string) {
  await showLineButtons(page)
  const chooser = page.waitForEvent('filechooser')
  await openButton(page).click()
  await (await chooser).setFiles(payload)
}

/** The line is on the map and the camera has stopped. */
async function drawn(page: Page) {
  await page.waitForFunction(
    () => {
      const map = window.__ubacMap
      return Boolean(map?.getLayer('ubac-track-line')) && !map?.isMoving()
    },
    undefined,
    { timeout: 60_000 },
  )
}

async function box(locator: Locator) {
  // MapLibre empties the credit for a moment each time it writes it again.
  let b = null as Awaited<ReturnType<Locator['boundingBox']>>
  await expect
    .poll(async () => {
      b = await locator.boundingBox()
      return b !== null
    })
    .toBe(true)
  if (!b) throw new Error('element has no box')
  return b
}

function overlaps(a: Awaited<ReturnType<typeof box>>, b: Awaited<ReturnType<typeof box>>) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

/** Where each point of the line is on screen, with the terrain under it. */
function onScreen(page: Page, points: [number, number][]) {
  return page.evaluate(
    (list) =>
      list.map((p) => {
        const at = window.__ubacMap?.project(p)
        return [at?.x ?? Number.NaN, at?.y ?? Number.NaN] as [number, number]
      }),
    points,
  )
}

/** Clear of the panel and the views, once the camera has allowed for the ground it has read. */
async function expectWhole(page: Page) {
  const size = page.viewportSize()
  if (!size) throw new Error('no viewport')
  await expect(async () => {
    expect(await page.evaluate(() => window.__ubacMap?.isMoving())).toBe(false)
    // The bar of a computer, or the low sheet that a phone has at its foot instead.
    const foot = page.locator(
      atDesk(page) ? '.sheet-tabs' : '.view-sheet:not([hidden]) .view-sheet__head',
    )
    const covering = [await box(panel(page)), await box(foot)]
    for (const [x, y] of await onScreen(page, LINE)) {
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(size.width)
      expect(y).toBeGreaterThan(0)
      expect(y).toBeLessThan(size.height)
      for (const c of covering) {
        expect(overlaps({ x, y, width: 1, height: 1 }, c)).toBe(false)
      }
    }
  }).toPass()
}

test.describe('open a GPX', () => {
  test('by the button: draws the line, frames it whole and shows the note', {
    tag: '@real-map',
  }, async ({ page }) => {
    const problems = watch(page)
    await ready(page)
    await expect(panel(page)).toBeHidden()
    await choose(page, file(gpx()))
    await expect(panel(page)).toBeVisible()
    await expect(panel(page)).toContainText('Saturday couloir')
    await expect(panel(page).getByText(NOTE)).toBeVisible()
    await drawn(page)
    await expectWhole(page)
    // It looks south, up the north face, and not at it from behind the summit.
    expect(
      Math.abs(await page.evaluate(() => window.__ubacMap?.getBearing() ?? 0)),
    ).toBeGreaterThan(160)
    const order = await page.evaluate(() => window.__ubacMap?.getLayersOrder() ?? [])
    expect(order.indexOf('ubac-track-line')).toBeGreaterThan(order.indexOf('slope'))
    // A lake or a road over the line would dim the colour of a steep stretch.
    for (const ground of ['basemap-water', 'basemap-roads-minor']) {
      expect(order).toContain(ground)
      expect(order.indexOf('ubac-track-line')).toBeGreaterThan(order.indexOf(ground))
    }
    expect(order.indexOf('ubac-track-line')).toBeLessThan(order.indexOf('peak-label-pyrenees'))
    expect(order.at(-1)).toBe('ubac-track-ends')
    expect(realErrors(problems)).toEqual([])
  })

  // Spec 009: the colours and the shading wait for the end of a flight that says it is one.
  test('flies to the line as it flies to a region', { tag: '@real-map' }, async ({ page }) => {
    await ready(page)
    await page.evaluate(() => {
      window.__ubacMap?.on('movestart', (event) => {
        if ('ubacFlight' in event) document.body.dataset.flight = JSON.stringify(event.ubacFlight)
      })
    })
    await choose(page, file(gpx()))
    await drawn(page)
    const flight = await page.evaluate(() => JSON.parse(document.body.dataset.flight ?? 'null'))
    expect(flight).toMatchObject({ zoom: expect.any(Number), center: expect.anything() })
  })

  test('by dropping it anywhere, without the browser opening the file', {
    tag: '@real-map',
  }, async ({ page }) => {
    await ready(page)
    for (const target of ['.map', '.view-picker', '.view-sheet:not([hidden])']) {
      const prevented = await page.evaluate(
        ([selector, text]) => {
          const data = new DataTransfer()
          data.items.add(new File([text], 'descent.gpx'))
          const at = document.querySelector(selector) ?? document.body
          return ['dragenter', 'dragover', 'drop'].map((type) => {
            const event = new DragEvent(type, {
              bubbles: true,
              cancelable: true,
              dataTransfer: data,
            })
            at.dispatchEvent(event)
            return event.defaultPrevented
          })
        },
        [target, gpx({ name: `Dropped on ${target}` })] as const,
      )
      expect(prevented).toEqual([true, true, true])
      await expect(panel(page)).toContainText(`Dropped on ${target}`)
    }
    await drawn(page)
  })

  test('jumps to the line under reduced motion', { tag: '@real-map' }, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await ready(page)
    await page.evaluate(() => {
      const map = window.__ubacMap
      let moves = 0
      map?.on('movestart', () => moves++)
      Object.assign(window, { __moves: () => moves })
    })
    await choose(page, file(gpx()))
    await drawn(page)
    expect(await page.evaluate(() => window.__ubacMap?.getPitch())).toBeCloseTo(55, 5)
    // A phone frames it in the room over the low sheet, from a little farther.
    await expect.poll(() => page.evaluate(() => window.__ubacMap?.getZoom())).toBeGreaterThan(11.5)
    await expectWhole(page)
  })

  test('removes the line and keeps no copy', async ({ page }) => {
    await ready(page)
    await choose(page, file(gpx({ name: SECRET.name }), SECRET.file))
    await drawn(page)
    await panel(page).getByRole('button', { name: 'Remove line' }).click()
    await expect(panel(page)).toBeHidden()
    await expect(openButton(page)).toBeFocused()
    const left = await page.evaluate(async () => ({
      source: Boolean(window.__ubacMap?.getSource('ubac-track')),
      ends: Boolean(window.__ubacMap?.getSource('ubac-track-ends')),
      text: document.body.textContent + document.body.innerHTML,
      storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }, document.cookie]),
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }))
    expect(left.source).toBe(false)
    expect(left.ends).toBe(false)
    expect(left.text).not.toContain(SECRET.name)
    expect(left.storage).toBe('[{"ubac:view":"relief"},{},""]')
    expect(left.databases).toBe(0)
    expect(left.caches).toBe(0)
  })

  test('sends nothing from the file anywhere (SC-002)', async ({ page, context }) => {
    const sent: string[] = []
    context.on('request', (request) => {
      sent.push(`${request.url()} ${JSON.stringify(request.headers())} ${request.postData() ?? ''}`)
    })
    page.on('console', (msg) => sent.push(msg.text()))
    page.on('pageerror', (error) => sent.push(error.message))
    await ready(page)
    const url = page.url()
    const points = LINE.map(([lng, lat]): [number, number] => [
      Number(`${lng.toFixed(3)}${SECRET.lon.slice(3)}`),
      Number(`${lat.toFixed(3)}${SECRET.lat.slice(3)}`),
    ])
    points[0] = [Number(`0.${SECRET.lon}`), Number(`42.${SECRET.lat}`)]
    const text = gpx({ name: SECRET.name, segments: [points] }).replace(
      '<trkpt ',
      `<wpt lat="0" lon="0"><time>${SECRET.time}</time></wpt><trkpt `,
    )
    await choose(page, file(text, SECRET.file))
    await drawn(page)
    // Let the tiles of the framed area go out.
    await page.waitForTimeout(3000)
    for (const value of Object.values(SECRET)) {
      for (const line of sent) expect(line).not.toContain(value)
    }
    // Framing the line does not write its place into the link.
    expect(page.url()).toBe(url)
    // Nor does a broken copy of the file reach the console.
    await choose(page, file(text.slice(0, -10), SECRET.file))
    await expect(alert(page)).toContainText(NOT_GPX)
    await expect(alert(page)).not.toContainText(SECRET.file)
    for (const value of Object.values(SECRET)) {
      for (const line of sent) expect(line).not.toContain(value)
    }
    expect(sent.length).toBeGreaterThan(0)
  })

  test('keeps the line out of the link when a move ends just before it is framed', {
    tag: '@real-map',
  }, async ({ page }) => {
    // The map jumps to the line, so whatever is written after that has its place.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await ready(page)
    const url = page.url()
    // MapLibre writes the link up to 300 ms after a move ends, when the map may be elsewhere.
    await page.evaluate(() => {
      const map = window.__ubacMap
      const zoom = map?.getZoom()
      const timer = setInterval(() => {
        if (map?.getZoom() !== zoom) clearInterval(timer)
        else map?.fire('moveend')
      }, 20)
    })
    await choose(page, file(gpx()))
    await drawn(page)
    await page.waitForTimeout(600)
    expect(page.url()).toBe(url)
  })

  test('writes the view to the link again once the user moves the map', async ({ page }) => {
    await ready(page)
    const url = page.url()
    await choose(page, file(gpx()))
    await drawn(page)
    await page.locator('canvas.maplibregl-canvas').press('ArrowRight')
    await expect.poll(() => page.url(), { timeout: 30_000 }).not.toBe(url)
  })

  test('closes the panel and frees the link when the line cannot be framed', async ({ page }) => {
    await ready(page)
    const url = page.url()
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) return
      const fly = map.flyTo.bind(map)
      map.flyTo = () => {
        map.flyTo = fly
        throw new Error('no flight')
      }
    })
    await choose(page, file(gpx()))
    await expect(alert(page)).toContainText('This file could not be opened.')
    await expect(panel(page)).toBeHidden()
    expect(await page.evaluate(() => Boolean(window.__ubacMap?.getSource('ubac-track')))).toBe(
      false,
    )
    await page.locator('canvas.maplibregl-canvas').press('ArrowRight')
    await expect.poll(() => page.url(), { timeout: 30_000 }).not.toBe(url)
  })

  test('shows HTML in the name as text', async ({ page }) => {
    await ready(page)
    const name = '<img src=x onerror="window.__pwned=1"><b>bold</b>'
    await choose(page, file(gpx({ name: `<![CDATA[${name}]]>` })))
    await expect(panel(page)).toContainText(name)
    await expect(panel(page).locator('img, b')).toHaveCount(0)
    expect(await page.evaluate(() => '__pwned' in window)).toBe(false)
  })

  test('keeps the map and the line when a file is bad (SC-005)', async ({ page }) => {
    const problems = watch(page)
    const requests: string[] = []
    page.on('request', (request) => requests.push(request.url()))
    await ready(page)
    await choose(page, file(gpx({ name: 'First line' })))
    await drawn(page)
    const dir = mkdtempSync(join(tmpdir(), 'ubac-gpx-'))
    const big = join(dir, 'big.gpx')
    writeFileSync(big, gpx().replace('</gpx>', `<!--${'x'.repeat(50 * 1024 * 1024)}--></gpx>`))
    const bad: [string, ReturnType<typeof file> | string, string][] = [
      ['empty', file(''), NOT_GPX],
      ['truncated', file(gpx().slice(0, 300)), NOT_GPX],
      ['not XML', file('lat,lon\n1,2'), NOT_GPX],
      ['binary', file('\u0000\u0001PK\u0003\u0004'), NOT_GPX],
      ['waypoints', file('<gpx><wpt lat="1" lon="1"/></gpx>'), NO_LINE],
      [
        'external entity',
        file(
          '<!DOCTYPE gpx [<!ENTITY x SYSTEM "https://evil.example/x">]><gpx><trk><name>&x;</name></trk></gpx>',
        ),
        NO_LINE,
      ],
      ['50 MB', big, TOO_LARGE],
    ]
    try {
      for (const [label, payload, message] of bad) {
        await choose(page, payload)
        await expect(alert(page), label).toContainText(message)
        await expect(panel(page), label).toContainText('First line')
        expect(
          await page.evaluate(() => Boolean(window.__ubacMap?.getLayer('ubac-track-line'))),
        ).toBe(true)
        await alert(page).getByRole('button', { name: 'Dismiss' }).click()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    expect(requests.filter((u) => u.includes('evil.example'))).toEqual([])
    expect(realErrors(problems)).toEqual([])
  })

  test('a newer file wins over one still being read', async ({ page }) => {
    await ready(page)
    const slow = gpx({
      name: 'Slow',
      segments: [Array.from({ length: 150_000 }, (_, i) => [0.65, 42.6 + i * 1e-7])],
    })
    await page.evaluate(
      async ([first, second]) => {
        const drop = (text: string) => {
          const data = new DataTransfer()
          data.items.add(new File([text], 'descent.gpx'))
          document.body.dispatchEvent(
            new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }),
          )
        }
        drop(first)
        await new Promise((resolve) => setTimeout(resolve, 20))
        drop(second)
      },
      [slow, gpx({ name: 'Newer' })] as const,
    )
    await expect(panel(page)).toContainText('Newer')
    await page.waitForTimeout(3000)
    await expect(panel(page)).toContainText('Newer')
  })

  test('loads the track code only when a file is opened', async ({ page }) => {
    const scripts: string[] = []
    page.context().on('request', (request) => scripts.push(request.url()))
    await ready(page)
    const track = () => scripts.filter((u) => /\/assets\/(trackCode|worker)-/.test(u))
    expect(track()).toEqual([])
    await choose(page, file(gpx()))
    await drawn(page)
    expect(track().length).toBeGreaterThan(0)
  })

  test('works by keyboard alone and axe finds nothing', async ({ page }) => {
    await ready(page)
    await showLineButtons(page)
    await openButton(page).focus()
    const chooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await chooser).setFiles(file(gpx()))
    await drawn(page)
    if (inSheet(page)) await settled(page.locator(SHEET))
    await grown(panel(page))
    // The compass is left out: its "N" is not in its accessible name, which is not of this feature.
    const scan = () =>
      new AxeBuilder({ page }).exclude('.maplibregl-map').exclude('.compass').analyze()
    expect((await scan()).violations).toEqual([])
    const remove = panel(page).getByRole('button', { name: 'Remove line' })
    await remove.focus()
    await page.keyboard.press('Enter')
    await expect(panel(page)).toBeHidden()
    await expect(openButton(page)).toBeFocused()
    await choose(page, file(''))
    await expect(alert(page)).toContainText(NOT_GPX)
    expect((await scan()).violations).toEqual([])
  })

  test('covers no other control, with the slope legend open or folded', async ({ page }, info) => {
    const sizes =
      info.project.name === 'mobile'
        ? [
            { width: 390, height: 844 },
            { width: 844, height: 390 },
          ]
        : [
            { width: 1440, height: 900 },
            { width: 768, height: 900 },
          ]
    // Where the controls sit is what is checked: no need to fly there, twice on a slow runner.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    for (const size of sizes) {
      await page.setViewportSize(size)
      await ready(page)
      await pickView(page, 'Slope')
      await choose(page, file(gpx({ name: 'A very long name of a day out '.repeat(8) })))
      await drawn(page)
      const others = {
        // One sheet holds both.
        ...(!inSheet(page) && { legend: page.locator(LEGEND) }),
        // Held sideways it leaves its room to the line's panel.
        ...(atDesk(page) && { bar: page.locator('.sheet-tabs') }),
        picker: viewPicker(page),
        // The panel of a computer holds the button, and its bar the search. At the foot of a phone
        // held upright the search is in the sheet.
        ...(!atDesk(page) && { open: openButton(page) }),
        ...(!inSheet(page) && {
          search:
            size.width > 720
              ? page.locator('.search__field')
              : page.getByRole('button', { name: /search/i }),
        }),
        compass: page.locator('.compass'),
        attribution: page.locator('.maplibregl-ctrl-attrib'),
      }
      // The credit takes no room until the sources load.
      await expect(others.attribution).toBeVisible({ timeout: 30_000 })
      const check = async (state: string) => {
        const mine = await box(panel(page))
        for (const [label, locator] of Object.entries(others)) {
          const theirs = await box(locator)
          expect(overlaps(mine, theirs), `panel over ${label}, ${size.width}, ${state}`).toBe(false)
          if (label === 'open') {
            for (const [name, l] of Object.entries(others)) {
              if (name === 'open') continue
              expect(overlaps(theirs, await box(l)), `open over ${name}, ${size.width}`).toBe(false)
            }
          }
        }
        await expect(panel(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
      }
      await check('folded')
      const details = page
        .getByRole('region', { name: 'Slope legend' })
        .getByRole('button', { name: 'Slope details' })
      if (await details.isVisible()) {
        await details.click()
        await check('open')
      }
      for (const button of [
        panel(page).getByRole('button', { name: 'Remove line' }),
        openButton(page),
      ]) {
        const b = await box(button)
        // To a tenth of a pixel: WebKit's sizes come with decimals.
        expect(Number(Math.min(b.width, b.height).toFixed(1))).toBeGreaterThanOrEqual(48)
      }
      // What went wrong with another file does not hide the note either.
      await choose(page, file(''))
      await expect(alert(page)).toContainText(NOT_GPX)
      if (!atDesk(page))
        expect(overlaps(await box(alert(page)), await box(panel(page)))).toBe(false)
      await expect(panel(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
    }
  })

  test('visual baseline: the line over the slope classes', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await ready(page)
    await pickView(page, 'Slope')
    await choose(page, file(gpx({ name: 'Saturday couloir' })))
    await drawn(page)
    await page.evaluate(() => {
      const map = window.__ubacMap
      if (!map) throw new Error('map is not exposed')
      map.setTerrain(null)
      for (const { id } of map.getStyle().layers) {
        if (id !== 'slope' && !id.startsWith('ubac-track'))
          map.setLayoutProperty(id, 'visibility', 'none')
      }
      map.jumpTo({ center: [0.657, 42.638], zoom: 14, pitch: 0, bearing: 0 })
    })
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.__ubacMap?.once('idle', () => resolve())
          window.__ubacMap?.triggerRepaint()
        }),
    )
    // The mask is as wide as the credit, which folds a few seconds after the map loads.
    // It is empty, and so hidden, until its sources load: its text hidden does not say it folded.
    const credit = page.locator('.maplibregl-ctrl-attrib')
    await expect(credit).not.toHaveClass(/maplibregl-compact-show/, { timeout: 30_000 })
    await expect(credit).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveScreenshot('track-over-slope.png', {
      mask: [page.locator('.maplibregl-ctrl-attrib'), page.getByRole('region', { name: /legend/ })],
    })
  })
})
