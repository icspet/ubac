import { fileURLToPath } from 'node:url'
import { slopeClass } from '@ubac/map-engine/slope'
import { committedFixtureClasses } from '../../../packages/slope-build/src/fixture'
import { mockBulletin } from './bulletin-mock'
import { isMissingLabelArchive, realErrors } from './known-errors'
import { pickView, viewPicker } from './map-views'
import { mockSlopedDem, at as slopedAt } from './sloped-dem'
import {
  expect,
  filterPanel,
  keepPicture,
  type Locator,
  openFilter,
  openGpx,
  type Page,
  pressDraw,
  showTab,
  sizeTag,
  test,
} from './test'

test.use({ map: 'heights' })

// Aneto, Pyrenees (3,404 m), and open Pacific, where the Mapterhorn archive has no tile.
const ANETO: View = { center: [0.6563, 42.6314], zoom: 12, pitch: 60 }
const OPEN_PACIFIC: View = { center: [-150, 3], zoom: 8, pitch: 0 }

// Open Atlantic: the archive holds a flat sea-level tile there, so the card and what sits
// behind it are the same on every run.
const OPEN_ATLANTIC: View = { center: [-30, 40], zoom: 8, pitch: 0 }

interface View {
  center: [number, number]
  zoom: number
  pitch: number
}

/**
 * The app flies to the Europe view on load, which would move the map under a tap, so jump to
 * the view and wait until the terrain under the centre has loaded at full detail (a tap on a pitched
 * map resolves to the wrong point while only coarse terrain is there).
 */
async function openAt(page: Page, view: View) {
  await page.goto('/')
  await page.locator('[data-map-ready]').waitFor()
  // Idle means every tile for the view is loaded and drawn, so the next tap is resolved
  // against the finished terrain and not a frame from before it arrived.
  await page.evaluate(
    (v) =>
      new Promise<void>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.jumpTo(v)
        map.once('idle', () => resolve())
      }),
    view,
  )
  if (view.pitch > 0) {
    await page.waitForFunction(
      () => {
        const map = window.__ubacMap
        return Boolean(map && (map.queryTerrainElevation(map.getCenter()) ?? 0) > 3250)
      },
      undefined,
      { timeout: 45_000 },
    )
  }
}

/** Screen position of the map centre, where the hash puts the point we want. */
async function mapCentre(page: Page) {
  const box = await page.locator('.map').boundingBox()
  if (!box) throw new Error('map has no box')
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function tap(page: Page, at: { x: number; y: number }) {
  if (test.info().project.name === 'mobile') await page.touchscreen.tap(at.x, at.y)
  else await page.mouse.click(at.x, at.y)
}

const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })

async function expectCardClearOf(readout: Locator, at: { x: number; y: number }) {
  const box = await readout.boundingBox()
  if (!box) throw new Error('card has no box')
  const covers =
    at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height
  expect(covers, `card ${JSON.stringify(box)} covers ${JSON.stringify(at)}`).toBe(false)
}

test.describe('point readout', () => {
  test('tap shows elevation and slope in mono, beside the point', async ({ page }) => {
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (msg) => {
      if (msg.type() === 'error' && !isMissingLabelArchive(msg)) problems.push(msg.text())
    })
    await openAt(page, ANETO)
    const at = await mapCentre(page)
    await tap(page, at)

    const readout = card(page)
    await expect(readout).toBeVisible({ timeout: 45_000 })
    const elevation = readout.locator('dd').nth(0)
    const slope = readout.locator('dd').nth(1)
    await expect(elevation).toHaveText(/^\d+ m$/)
    await expect(slope).toHaveText(/^\d+\.\d°$/)
    const metres = Number((await elevation.innerText()).replace(/[^\d]/g, ''))
    expect(metres).toBeGreaterThan(3250)
    expect(metres).toBeLessThan(3450)
    for (const figure of [elevation, slope]) {
      const style = await figure.evaluate((el) => {
        const s = getComputedStyle(el)
        return { family: s.fontFamily, numeric: s.fontVariantNumeric }
      })
      expect(style.family).toContain('Mono')
      expect(style.numeric).toContain('tabular-nums')
    }
    await expectCardClearOf(readout, at)
    expect(realErrors(problems)).toEqual([])
  })

  test('close button and Escape dismiss it', async ({ page }) => {
    await openAt(page, ANETO)
    const at = await mapCentre(page)
    await tap(page, at)
    await expect(card(page)).toBeVisible({ timeout: 45_000 })

    const close = page.getByRole('button', { name: 'Close point readout' })
    // Layout size, not the bounding box: the card is still scaling in.
    const size = await close.evaluate((el) => [el.clientWidth, el.clientHeight])
    expect(size[0]).toBeGreaterThanOrEqual(48)
    expect(size[1]).toBeGreaterThanOrEqual(48)
    await close.click()
    await expect(card(page)).toHaveCount(0)

    // A second tap on the same spot within half a second is a double tap: it zooms and reads nothing.
    await page.waitForTimeout(600)
    await tap(page, at)
    await expect(card(page)).toBeVisible({ timeout: 45_000 })
    await page.keyboard.press('Escape')
    await expect(card(page)).toHaveCount(0)
  })

  test('a point with no elevation data says so and shows no figures', async ({ page }) => {
    await openAt(page, OPEN_PACIFIC)
    const at = await mapCentre(page)
    await tap(page, at)

    const readout = card(page)
    await expect(readout).toContainText('No data', { timeout: 45_000 })
    await expect(readout.locator('dd')).toHaveCount(0)
    await expect(readout.locator('.readout__row')).not.toContainText(/\d/)
    await expectCardClearOf(readout, at)
  })

  test('hover previews a point on a mouse, and panning still works', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'touch has no hover')
    await openAt(page, ANETO)
    const at = await mapCentre(page)
    await page.mouse.move(at.x, at.y)
    await page.mouse.move(at.x + 3, at.y + 3)
    await expect(card(page)).toBeVisible({ timeout: 45_000 })
    // A preview has no close button; it goes when the pointer leaves the map.
    await expect(page.getByRole('button', { name: 'Close point readout' })).toHaveCount(0)

    const before = await page.evaluate(() => window.__ubacMap?.getCenter().lng)
    await page.mouse.down()
    await page.mouse.move(at.x + 120, at.y + 40, { steps: 6 })
    await page.mouse.up()
    const after = await page.evaluate(() => window.__ubacMap?.getCenter().lng)
    expect(after).not.toBe(before)
    await expect(card(page)).toHaveCount(0)
  })

  test('a tap on a tilted map right after a jump ends on the right place (#31)', async ({
    page,
  }) => {
    await page.goto('/')
    await page.locator('[data-map-ready]').waitFor()
    // No wait for idle or for the terrain: the tap lands while only coarse relief is loaded.
    await page.evaluate((v) => window.__ubacMap?.jumpTo(v), ANETO)
    await tap(page, await mapCentre(page))
    const elevation = card(page).locator('dd').nth(0)
    await expect(elevation).toBeVisible({ timeout: 45_000 })
    // The card may first show a wrong place; it must settle on Aneto once the relief loads.
    await expect
      .poll(async () => Number((await elevation.innerText()).replace(/[^\d]/g, '')), {
        timeout: 45_000,
      })
      .toBeGreaterThan(3250)
  })

  test('figures that arrive late leave the focus where it has gone since', async ({ page }) => {
    await openAt(page, ANETO)
    const views = viewPicker(page)
    await views.evaluate((button: HTMLElement) => {
      const canvas = document.querySelector<HTMLElement>('canvas.maplibregl-canvas')
      canvas?.focus()
      canvas?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      button.focus()
    })
    await expect(page.getByRole('button', { name: 'Close point readout' })).toBeVisible()
    await expect(views).toBeFocused()
  })

  test('keyboard: Enter pins the map centre, focus and announcement follow (#32)', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'needs a keyboard')
    await openAt(page, ANETO)
    await page.locator('canvas.maplibregl-canvas').focus()
    await page.keyboard.press('Enter')

    const readout = card(page)
    await expect(readout).toBeVisible({ timeout: 45_000 })
    const close = page.getByRole('button', { name: 'Close point readout' })
    await expect(close).toBeFocused()
    // One persistent live region receives the text.
    const live = page.locator('[data-readout-status]')
    await expect(live).toHaveAttribute('role', 'status')
    await expect(live).toHaveText(/^Elevation \d+ m\. Slope \d+\.\d°\. Aspect [^.]+\.$/)

    // Escape closes it, clears the announcement and hands focus back to the map.
    await page.keyboard.press('Escape')
    await expect(readout).toHaveCount(0)
    await expect(live).toHaveText('')
    await expect(page.locator('canvas.maplibregl-canvas')).toBeFocused()

    // Pan with an arrow key, press Enter again: the point follows the new centre.
    await page.keyboard.press('Enter')
    await expect(readout).toBeVisible({ timeout: 45_000 })
    await page.keyboard.press('Escape')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await expect(readout).toBeVisible({ timeout: 45_000 })
  })

  test('the card of a link sits by its point once the relief has loaded', async ({ page }) => {
    // Tilted, so that the relief moves the point on the screen after the card is made.
    await page.goto('/?point=42.63140,0.65630#12/42.6314/0.6563/0/60')
    await expect(card(page).locator('dd').first()).toBeVisible({ timeout: 45_000 })
    await page.waitForFunction(() => {
      const map = window.__ubacMap
      return Boolean(map?.loaded() && (map.queryTerrainElevation([0.6563, 42.6314]) ?? 0) > 3250)
    })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const p = window.__ubacMap?.project([0.6563, 42.6314])
          const mark = document.querySelector('.readout__mark')?.getBoundingClientRect()
          if (!p || !mark) return Number.POSITIVE_INFINITY
          return Math.hypot(mark.x + mark.width / 2 - p.x, mark.y + mark.height / 2 - p.y)
        }),
      )
      .toBeLessThan(1)
  })

  test('card matches the visual baseline', async ({ page }) => {
    await openAt(page, OPEN_ATLANTIC)
    await tap(page, await mapCentre(page))
    const readout = card(page)
    await expect(readout.locator('dd').first()).toBeVisible({ timeout: 45_000 })
    await expect(readout).toHaveScreenshot('card.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })
})

// SC-009 c and d: the card's degrees fall in the class the fixture's class tile has under the
// point. The card reads the live Mapterhorn DEM and the fixture was built from it (its README
// records the ETag), so a later republish could move a pixel near a threshold. These pixels
// were chosen so that the slope of each pixel and of the 8 around it is at least 1.8 degrees
// from every threshold: a republish or a tap one pixel off still gives the same class.
const ANETO_TILE = { z: 13, x: 4110, y: 3021 }
const PARITY_PIXELS = [
  { px: 173, py: 63, label: 'flat (0.0 degrees)' },
  { px: 416, py: 196, label: '30 to 35 (32.9 degrees)' },
  { px: 319, py: 494, label: '35 to 40 (37.3 degrees)' },
  { px: 272, py: 483, label: '40 to 45 (42.6 degrees)' },
  { px: 258, py: 99, label: '45 and over (76.4 degrees)' },
]

const classIndex = (degrees: number) => {
  const cls = slopeClass(degrees)
  return cls === null ? 0 : { 30: 1, 35: 2, 40: 3, 45: 4 }[cls]
}

/** Centre of a pixel of a 512 px tile, in degrees. */
function pixelCentre(tile: { z: number; x: number; y: number }, px: number, py: number) {
  const n = 2 ** tile.z
  const lng = ((tile.x + (px + 0.5) / 512) / n) * 360 - 180
  const fy = (tile.y + (py + 0.5) / 512) / n
  return { lng, lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * fy))) * 180) / Math.PI }
}

test.describe('point readout matches the class tile', () => {
  test('the class of the degrees shown is the class tile pixel under the point', async ({
    page,
  }) => {
    const classes = await committedFixtureClasses(ANETO_TILE)
    if (!classes) throw new Error('the fixture has no Aneto tile')
    // Straight down, so the tap at the centre resolves to the centre whatever the terrain;
    // at z16 one z13 DEM pixel is 8 px wide.
    await openAt(page, { center: [0.6563, 42.6314], zoom: 16, pitch: 0 })
    const at = await mapCentre(page)
    for (const { px, py, label } of PARITY_PIXELS) {
      const { lng, lat } = pixelCentre(ANETO_TILE, px, py)
      await page.evaluate(
        (c) =>
          new Promise<void>((resolve) => {
            const map = window.__ubacMap
            if (!map) throw new Error('map is not exposed')
            map.jumpTo({ center: c })
            map.once('idle', () => resolve())
          }),
        [lng, lat] as [number, number],
      )
      await page.keyboard.press('Escape')
      await tap(page, at)
      const slope = card(page).locator('dd').nth(1)
      await expect(slope, label).toHaveText(/^\d+\.\d°$/, { timeout: 45_000 })
      const degrees = Number((await slope.innerText()).replace('°', ''))
      const painted = classes[py * 512 + px]
      expect(classIndex(degrees), `${label}: card says ${degrees}°`).toBe(painted)

      // Spec 010, FR-009: the swatch is that class, and below 30° there is none.
      const swatch = card(page).locator('.legend__swatch')
      const cls = slopeClass(degrees)
      await expect(swatch, label).toHaveCount(cls === null ? 0 : 1)
      if (cls !== null) {
        await expect(swatch).toHaveAttribute('data-class', String(cls))
      }

      // SC-009 d: zoomed out, the map paints the steepest class of the pixels under each
      // pixel, so it is never lower than the card's.
      for (let z = 12; z >= 8; z--) {
        const shift = 13 - z
        const parent = { z, x: ANETO_TILE.x >> shift, y: ANETO_TILE.y >> shift }
        const parentClasses = await committedFixtureClasses(parent)
        if (!parentClasses) throw new Error(`the fixture has no ${z}/${parent.x}/${parent.y}`)
        const gx = (ANETO_TILE.x * 512 + px) >> shift
        const gy = (ANETO_TILE.y * 512 + py) >> shift
        const zoomedOut = parentClasses[(gy - parent.y * 512) * 512 + (gx - parent.x * 512)] ?? 0
        expect(zoomedOut, `${label} at z${z}`).toBeGreaterThanOrEqual(classIndex(degrees))
      }
    }
  })
})

// Spec 010, user story 4: the point in the link, its class colour and its coordinates.
test.describe('a marked point', { tag: '@light-map' }, () => {
  const AT = '42.63140, 0.65630'
  const POINT = 'point=42.63140,0.65630'
  const HASH = '#12/42.6314/0.6563'

  const query = (page: Page) => new URL(page.url()).search
  const coords = (page: Page) => card(page).locator('.readout__coordinates')
  const copy = (page: Page) => card(page).getByRole('button', { name: /Cop/ })
  const close = (page: Page) => page.getByRole('button', { name: 'Close point readout' })

  async function open(page: Page, url: string) {
    await page.goto(url)
    await page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })
  }

  const idle = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          window.__ubacMap?.once('idle', () => resolve())
          window.__ubacMap?.triggerRepaint()
        }),
    )

  /** Where the point is drawn on the screen. */
  async function drawn(page: Page, lng = 0.6563, lat = 42.6314) {
    const box = await page.locator('.map').boundingBox()
    if (!box) throw new Error('map has no box')
    const p = await page.evaluate((c) => window.__ubacMap?.project(c), [lng, lat] as [
      number,
      number,
    ])
    if (!p) throw new Error('map is not exposed')
    return { x: box.x + p.x, y: box.y + p.y }
  }

  test('a tap writes it in the address, and closing takes it away', async ({ page }, info) => {
    await open(page, `/${HASH}`)
    await idle(page)
    if (info.project.name === 'desktop') {
      const at = await mapCentre(page)
      await page.mouse.move(at.x, at.y)
      await page.mouse.move(at.x + 3, at.y + 3)
      await expect(card(page)).toBeVisible()
      // A preview is not a marked point, and has no coordinates to copy.
      await expect(coords(page)).toHaveCount(0)
      expect(query(page)).not.toContain('point=')
    }
    await tap(page, await mapCentre(page))
    await expect(coords(page)).toHaveText(/^42\.63\d{3}, 0\.65\d{3}$/)
    const shown = await coords(page).innerText()
    await expect.poll(() => query(page)).toContain(`point=${shown.replace(' ', '')}`)
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }))
    expect(stored).not.toContain(shown.split(',')[0])
    await close(page).click()
    await expect.poll(() => query(page)).not.toContain('point=')
  })

  test('a tap on the edge of a DEM pixel reads as its link does', async ({ page }) => {
    // Just beside the border between two z13 pixels, on the side that 5 decimals leave.
    const edge = ((4110 + 271 / 512) / 2 ** 13) * 360 - 180
    const lng = Number(edge.toFixed(5)) > edge ? edge - 1e-7 : edge + 1e-7
    await open(page, `/${HASH}`)
    await idle(page)
    await page.evaluate(
      (lngLat) => {
        const map = window.__ubacMap
        map?.fire('click', { lngLat, point: map.project(lngLat), originalEvent: {} })
      },
      { lng, lat: 42.6314 },
    )
    // Only the terrain figures: the forecast's hour and the danger can change between the two.
    const figures = card(page).locator('.readout__row dd')
    await expect(figures.first()).toBeVisible()
    const tapped = await figures.allInnerTexts()
    await expect.poll(() => query(page)).toContain('point=')
    await page.reload()
    await expect(figures.first()).toBeVisible()
    await expect(figures).toHaveText(tapped)
  })

  test('an opened GPX keeps the point out of the link until the map moves', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page, '/?view=filter#8/46/10')
    await openGpx(page, {
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(
        '<gpx version="1.1" creator="t"><trk><trkseg><trkpt lat="42.63" lon="0.65"/><trkpt lat="42.64" lon="0.66"/></trkseg></trk></gpx>',
      ),
    })
    const resting = () =>
      page.waitForFunction(() => {
        const map = window.__ubacMap
        return Boolean(map && !map.isMoving() && map.getCenter().lat < 43)
      })
    await resting()
    await showTab(page, 'view')
    const canvas = page.locator('canvas.maplibregl-canvas')
    // Enter pins the centre, over the line.
    await canvas.focus()
    await page.keyboard.press('Enter')
    await expect(coords(page)).toBeVisible()
    await expect.poll(() => query(page)).not.toContain('point=')
    expect(new URL(page.url()).hash).toBe('#8/46/10')
    await openFilter(page)
    await filterPanel(page).getByRole('button', { name: 'Copy link' }).click()
    expect(await page.evaluate(() => navigator.clipboard.readText())).not.toContain('point=')

    // A move of the user ends the hold, and the point still pinned goes in with no other tap.
    const shown = await coords(page).innerText()
    await canvas.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => query(page)).toContain(`point=${shown.replace(' ', '')}`)
    expect(new URL(page.url()).hash).not.toBe('#8/46/10')
  })

  test('a link opens its point pinned, exact and without taking the focus', async ({ page }) => {
    await open(page, `/?${POINT}${HASH}`)
    await expect(coords(page)).toHaveText(AT)
    await expect(close(page)).toBeVisible()
    await idle(page)
    await expect(coords(page)).toHaveText(AT)
    expect(query(page)).toContain(POINT)
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    await expect(page.locator('[data-readout-status]')).toHaveText(/^Elevation \d+ m\./)
  })

  test('a bad point is ignored with no error', async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    for (const bad of ['aneto', '91,0', '']) {
      await open(page, `/?point=${bad}${HASH}`)
      await idle(page)
      await expect(card(page)).toHaveCount(0)
      await expect.poll(() => query(page)).toBe('?view=relief')
    }
    expect(errors).toEqual([])
  })

  test('the avalanche view shows no card and keeps no point', async ({ page }) => {
    await mockBulletin(page)
    await open(page, `/?view=avalanche&${POINT}${HASH}`)
    await expect.poll(() => query(page)).toBe('?view=avalanche')
    await expect(card(page)).toHaveCount(0)
    // Nor does it come back with another view.
    await pickView(page, 'Relief')
    await idle(page)
    await expect(card(page)).toHaveCount(0)
    expect(query(page)).toBe('?view=relief')
  })

  test('drawing takes the point out of the address', async ({ page }) => {
    await open(page, `/?${POINT}${HASH}`)
    await expect(card(page)).toBeVisible()
    await pressDraw(page)
    await expect(card(page)).toHaveCount(0)
    await expect.poll(() => query(page)).not.toContain('point=')
  })

  test('the filter link carries the point', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page, `/?view=filter&slope=30-45&${POINT}${HASH}`)
    await expect(card(page)).toBeVisible()
    await openFilter(page)
    // Under the tabs of a phone at the middle height: the focus raises the sheet.
    await page.getByRole('button', { name: 'Copy link' }).press('Enter')
    await expect(page.getByRole('button', { name: 'Link copied' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
      `?view=filter&slope=30-45&${POINT}#`,
    )
  })

  test('copies the coordinates and says so without moving anything', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page, `/?${POINT}${HASH}`)
    await expect(coords(page)).toHaveText(AT)
    await idle(page)
    await expect(copy(page)).toHaveAccessibleName('Copy coordinates')
    const boxes = async () => {
      const found = []
      for (const part of [card(page), coords(page), copy(page), close(page)]) {
        found.push(await part.boundingBox())
      }
      return found
    }
    // The card scales in: wait for it to rest.
    await card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
    const before = await boxes()
    await copy(page).click()
    await expect(copy(page)).toHaveAccessibleName('Copied')
    await expect(card(page).getByRole('status')).toHaveText('Coordinates copied')
    expect(await boxes()).toEqual(before)
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(AT)
    await expect(copy(page)).toHaveAccessibleName('Copy coordinates')
  })

  test('shows the coordinates to copy by hand when the clipboard refuses', async ({ page }) => {
    await page.addInitScript(() => {
      navigator.clipboard.writeText = () => Promise.reject(new DOMException('denied'))
    })
    await open(page, `/?${POINT}${HASH}`)
    const asked = new Promise<string>((resolve) => {
      page.once('dialog', (dialog) => {
        resolve(dialog.defaultValue())
        void dialog.dismiss()
      })
    })
    await copy(page).click()
    expect(await asked).toBe(AT)
    await expect(copy(page)).toHaveAccessibleName('Copy coordinates')
  })

  test('gives no slope where the next tile cannot be read, as in the visual baseline', async ({
    page,
  }) => {
    await mockSlopedDem(page, { bands: [[512, 40]], brokenNorth: true })
    const [lng, lat] = slopedAt(0.5)
    await open(page, `/?point=${lat.toFixed(5)},${lng.toFixed(5)}#13/${lat}/${lng}`)
    const figures = card(page).locator('dd')
    await expect(figures.nth(0)).toHaveText(/^\d+ m$/)
    await expect(figures.nth(1)).toHaveText('Unknown')
    await expect(figures.nth(2)).toHaveText('Unknown')
    await expect(card(page).locator('.legend__swatch')).toHaveCount(0)
    await expect(card(page)).toContainText('Part of the terrain here could not be read')
    await expect(card(page).locator('.readout__row')).toHaveScreenshot('slope-unknown.png', {
      stylePath: fileURLToPath(new URL('./screenshot.css', import.meta.url)),
    })
  })

  test('with no data the coordinates are there, and no swatch', async ({ page }) => {
    await open(page, '/?point=3.00000,-150.00000#8/3/-150')
    await expect(card(page)).toContainText('No data')
    await expect(coords(page)).toHaveText('3.00000, -150.00000')
    await expect(card(page).locator('.legend__swatch')).toHaveCount(0)
    await expect(copy(page)).toBeVisible()
  })

  for (const size of [
    { width: 1440, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 844, height: 390 },
  ]) {
    test(`a link with no place opens with the point and its card in sight at ${size.width}x${size.height}`, {
      tag: sizeTag(size.width < 900),
    }, async ({ page }) => {
      await page.setViewportSize(size)
      await open(page, `/?view=slope&${POINT}`)
      await expect(coords(page)).toHaveText(AT)
      await idle(page)
      await card(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
      const zoom = await page.evaluate(() => window.__ubacMap?.getZoom())
      expect(zoom).toBeCloseTo(12, 1)
      await keepPicture(page, `link-${size.width}`)
      const at = await drawn(page)
      // The map's credit lies over part of the card, and on the smallest phone over the point, until
      // it folds by itself.
      await expect(page.locator('.maplibregl-ctrl-attrib')).not.toHaveClass(/compact-show/)
      // Nothing lies over the point.
      const over = await page.evaluate(
        ({ x, y }) => document.elementFromPoint(x, y)?.outerHTML.slice(0, 120),
        at,
      )
      expect(over).toMatch(/^<canvas/)
      await expectCardClearOf(card(page), at)
      const box = await card(page).boundingBox()
      if (!box) throw new Error('card has no box')
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(size.width)
      expect(box.y).toBeGreaterThanOrEqual(0)
      expect(box.y + box.height).toBeLessThanOrEqual(size.height)
      for (const button of [copy(page), close(page)]) {
        const b = await button.boundingBox()
        if (!b) throw new Error('no button')
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(48)
        // And nothing lies over the button.
        const over = await button.evaluate((el) => {
          const r = el.getBoundingClientRect()
          const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          return el.contains(top) ? '' : (top?.outerHTML.slice(0, 120) ?? 'nothing')
        })
        expect(over, `over ${await button.getAttribute('class')}`).toBe('')
      }
    })
  }
})
