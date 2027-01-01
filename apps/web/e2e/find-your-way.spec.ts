import { mockBulletin } from './bulletin-mock'
import { isMissingArchive, realErrors } from './known-errors'
import { pickView } from './map-views'
import { ANETO_VIEW, mockDem, mockMapterhorn } from './mapterhorn-mock'
import {
  closeFilter,
  expect,
  inSheet,
  LEGEND,
  type Locator,
  openFilter,
  type Page,
  sizeTag,
  switcher,
  test,
} from './test'

test.use({ map: 'light' })

// Spec 010: reopen where you left, the 2D/3D button and "where I am".

/** Digits that no rounded value and no tile address can show by chance. */
const EXACT = { latitude: 42.636789, longitude: 0.657123, accuracy: 25 }
/** The exact position to 4 decimals, cut and rounded. */
const LEAKS = [/42[.,]636[78]/, /0[.,]657[12]/]

const tilt = (page: Page) => page.getByRole('button', { name: '3D', exact: true })
const locate = (page: Page) => page.getByRole('button', { name: 'Show my location' })
const said = (page: Page) => page.locator('[data-location-status]')
const ready = (page: Page) => page.locator('[data-map-ready]').waitFor({ timeout: 60_000 })

async function open(page: Page, url = '/') {
  await page.goto(url)
  await ready(page)
}

const camera = (page: Page) =>
  page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    const { lng, lat } = map.getCenter()
    return {
      lng,
      lat,
      zoom: map.getZoom(),
      pitch: map.getPitch(),
      bearing: map.getBearing(),
      moving: map.isMoving(),
    }
  })

const rest = (page: Page) => expect.poll(async () => (await camera(page)).moving).toBe(false)

async function allow(page: Page, position = EXACT) {
  await page.context().grantPermissions(['geolocation'])
  await page.context().setGeolocation(position)
}

/** Stands in for the browser's answer. */
const answer = (page: Page, code: 1 | 2 | 3 | 'none') =>
  page.addInitScript((code) => {
    navigator.geolocation.getCurrentPosition = (_ok, fail) => {
      if (code !== 'none') fail?.({ code } as GeolocationPositionError)
    }
  }, code)

/**
 * The dot is drawn on the exact point, inside the screen and with nothing over it. On a tilted
 * relief a ridge can stand in front of it, and MapLibre then answers no query there: `behindRidges`
 * asks only for the place on screen and the layer.
 */
async function dotInView(page: Page, position = EXACT, behindRidges = false) {
  await rest(page)
  await expect
    .poll(() =>
      page.evaluate(
        ([lng, lat, behindRidges]) => {
          const map = window.__ubacMap
          if (!map) return 'no map'
          const at = map.project([lng, lat])
          const box = map.getCanvas().getBoundingClientRect()
          const over = document.elementFromPoint(box.x + at.x, box.y + at.y)
          if (over !== map.getCanvas()) return `under ${over?.className ?? 'nothing'}`
          if (behindRidges) return map.getLayer('ubac-location-dot') ? 'seen' : 'not drawn'
          const drawn = map.queryRenderedFeatures(at, { layers: ['ubac-location-dot'] })
          return drawn.length > 0 ? 'seen' : 'not drawn'
        },
        [position.longitude, position.latitude, behindRidges] as const,
      ),
    )
    .toBe('seen')
}

const hasDot = (page: Page) =>
  page.evaluate(() => Boolean(window.__ubacMap?.getSource('ubac-location')))

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mockMapterhorn(page)
  await mockDem(page)
})

test.describe('reopening', () => {
  const HASH = `#12/${ANETO_VIEW[1].toFixed(4)}/${ANETO_VIEW[0].toFixed(4)}/-20/40`

  test('opens the bare address where the map was left', async ({ page, isMobile }) => {
    await open(page, `/${HASH}`)
    await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [1.5, 42.6], zoom: 11.5 }))
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('ubac:camera')))
      .toBe('#11.5/42.6/1.5/-20/40')
    await open(page)
    const view = await camera(page)
    expect(view.moving).toBe(false)
    expect(view.lng).toBeCloseTo(1.5, 4)
    expect(view.lat).toBeCloseTo(42.6, 4)
    expect(view.zoom).toBeCloseTo(11.5, 2)
    expect(view.bearing).toBeCloseTo(-20, 1)
    expect(view.pitch).toBeCloseTo(40, 1)
    // So that a link copied now says what is on screen.
    expect(new URL(page.url()).hash).toBe('#11.5/42.6/1.5/-20/40')
    // Somewhere else than the named views. A phone has no zone switcher to say it.
    if (!isMobile) await expect(page.getByRole('radio', { name: 'Europe' })).not.toBeChecked()
  })

  test('lets a link win over what is saved', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('ubac:camera', '#8/46/10'))
    await open(page, `/${HASH}`)
    expect((await camera(page)).lat).toBeCloseTo(ANETO_VIEW[1], 3)
  })

  for (const [name, script] of [
    ['nothing saved', () => {}],
    ['data that is no address', () => localStorage.setItem('ubac:camera', 'nonsense')],
    ['a latitude out of range', () => localStorage.setItem('ubac:camera', '#8/91/1')],
    ['numbers out of range', () => localStorage.setItem('ubac:camera', '#8/999/1')],
    [
      'a blocked store',
      () => {
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('blocked', 'SecurityError')
          },
        })
      },
    ],
  ] as const) {
    test(`opens Europe with ${name}`, async ({ page, isMobile }) => {
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      page.on('console', (message) => {
        if (message.type() === 'error' && !isMissingArchive(message)) errors.push(message.text())
      })
      await page.addInitScript(script)
      await open(page)
      const view = await camera(page)
      expect(view.zoom).toBeCloseTo(5.2, 2)
      expect(view.lat).toBeCloseTo(46.2, 2)
      if (!isMobile) await expect(page.getByRole('radio', { name: 'Europe' })).toBeChecked()
      expect(realErrors(errors)).toEqual([])
    })
  }

  test('@real-map does not save the place of an opened line, tilted or turned', async ({
    page,
  }) => {
    const kept = () =>
      page.evaluate(() => [localStorage.getItem('ubac:camera'), window.location.hash])
    await open(page, '/#8/46/10')
    await page.locator('input[type="file"]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(
        '<gpx version="1.1" creator="t"><trk><trkseg><trkpt lat="42.63" lon="0.65"/><trkpt lat="42.64" lon="0.66"/></trkseg></trk></gpx>',
      ),
    })
    await expect.poll(async () => (await camera(page)).lat).toBeLessThan(43)
    await rest(page)
    const before = await kept()
    expect(before).toEqual([null, '#8/46/10'])

    // The line is framed tilted: flat, then tilted again, then turned and put north up.
    for (const pitch of [0, 60]) {
      await tilt(page).click()
      await expect.poll(async () => (await camera(page)).pitch).toBeCloseTo(pitch, 0)
      await rest(page)
      expect(await kept()).toEqual(before)
    }
    await page.evaluate(() => window.__ubacMap?.jumpTo({ bearing: 90 }))
    await page.getByRole('button', { name: /^Reset bearing to north/ }).click()
    await expect.poll(async () => (await camera(page)).bearing).toBeCloseTo(0, 0)
    await rest(page)
    expect(await kept()).toEqual(before)
  })
})

test('stores no camera until the map is somewhere else', async ({ page }) => {
  const saved = () => page.evaluate(() => localStorage.getItem('ubac:camera'))
  await open(page)
  // A resize ends a move without going anywhere.
  await page.setViewportSize({ width: 900, height: 700 })
  await rest(page)
  expect(await saved()).toBeNull()
  await page.evaluate(() => window.__ubacMap?.jumpTo({ zoom: 7 }))
  await expect.poll(saved).not.toBeNull()
})

test.describe('the 3D button', () => {
  test('tilts and flattens without moving, and follows any other tilt', async ({ page }) => {
    await open(page, '/#11/42.6/1.5/-30')
    const before = await camera(page)
    await expect(tilt(page)).toHaveAttribute('aria-pressed', 'false')
    await tilt(page).click()
    await expect.poll(async () => (await camera(page)).pitch).toBeCloseTo(60, 1)
    await expect(tilt(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(tilt(page).locator('svg')).toHaveAttribute('data-filled', 'true')
    const tilted = await camera(page)
    expect(tilted.lng).toBeCloseTo(before.lng, 4)
    expect(tilted.lat).toBeCloseTo(before.lat, 4)
    expect(tilted.zoom).toBeCloseTo(before.zoom, 2)
    expect(tilted.bearing).toBeCloseTo(-30, 1)
    await tilt(page).click()
    await expect.poll(async () => (await camera(page)).pitch).toBeCloseTo(0, 1)
    await expect(tilt(page)).toHaveAttribute('aria-pressed', 'false')
    // A tilt by gesture or keyboard.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ pitch: 25 }))
    await expect(tilt(page)).toHaveAttribute('aria-pressed', 'true')
    await page.evaluate(() => window.__ubacMap?.jumpTo({ pitch: 0.2 }))
    await expect(tilt(page)).toHaveAttribute('aria-pressed', 'false')
  })

  test('is already pressed on a tilted link', async ({ page }) => {
    await open(page, '/#11/42.6/1.5/0/45')
    await expect(tilt(page)).toHaveAttribute('aria-pressed', 'true')
  })

  test('jumps under reduced motion', async ({ page }) => {
    await open(page)
    await tilt(page).click()
    expect((await camera(page)).pitch).toBe(60)
  })

  test('moves there otherwise, and a move of the user takes over', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await open(page, '/#11/42.6/1.5')
    const moving = await page.evaluate(() => {
      document.querySelector<HTMLButtonElement>('.tilt-button')?.click()
      const map = window.__ubacMap
      const eased = map?.isMoving()
      map?.stop()
      return eased
    })
    expect(moving).toBe(true)
    expect((await camera(page)).pitch).toBeLessThan(60)
  })
})

test.describe('where I am', () => {
  test('asks for nothing before the press, and reads once for each', async ({ page }) => {
    await allow(page)
    await page.addInitScript(() => {
      const w = window as unknown as { reads: number }
      w.reads = 0
      const read = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
      navigator.geolocation.getCurrentPosition = (...args) => {
        w.reads++
        read(...args)
      }
      navigator.geolocation.watchPosition = () => {
        throw new Error('the position is not to be followed')
      }
    })
    const reads = () => page.evaluate(() => (window as unknown as { reads: number }).reads)
    await open(page, '/#8/46/10')
    expect(await reads()).toBe(0)
    expect(await hasDot(page)).toBe(false)
    await locate(page).click()
    await dotInView(page)
    expect(await reads()).toBe(1)
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'true')
    await expect(locate(page).locator('svg')).toHaveAttribute('data-filled', 'true')
    await expect(said(page)).toHaveText('Location shown')

    // The map is elsewhere: a press reads again.
    await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [10, 46], zoom: 8 }))
    await locate(page).click()
    await dotInView(page)
    expect(await reads()).toBe(2)

    // The dot is in view: a press takes it away.
    await locate(page).click()
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'false')
    expect(await hasDot(page)).toBe(false)
    expect(await reads()).toBe(2)
  })

  test('stops saying that the map is there once it is dragged away, and goes back', async ({
    page,
  }) => {
    await allow(page)
    await open(page, '/#8/46/10')
    await locate(page).click()
    await dotInView(page)
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'true')
    // Nearer or turned round, it is still there.
    await page.evaluate(() => {
      const map = window.__ubacMap
      map?.jumpTo({ zoom: map.getZoom() + 0.5, bearing: 30 })
    })
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'true')
    await page.evaluate(() => window.__ubacMap?.panBy([120, 0], { duration: 0 }))
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'false')
    await expect(locate(page).locator('svg')).not.toHaveAttribute('data-filled', 'true')
    // The dot is still in sight, and a press takes the map back to it.
    expect(await hasDot(page)).toBe(true)
    await locate(page).click()
    await dotInView(page)
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'true')
  })

  test('does not stack presses while it reads', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { reads: number }
      w.reads = 0
      navigator.geolocation.getCurrentPosition = () => {
        w.reads++
      }
    })
    await open(page)
    await locate(page).click()
    await locate(page).click()
    await expect(said(page)).toHaveText('Finding your location')
    await expect(said(page)).toBeVisible()
    expect(await page.evaluate(() => (window as unknown as { reads: number }).reads)).toBe(1)
  })

  for (const [code, message] of [
    [1, 'Location permission denied'],
    [2, 'Location not available'],
    [3, 'Location request timed out'],
  ] as const) {
    test(`says "${message}" and leaves the map`, async ({ page }) => {
      await answer(page, code)
      await open(page)
      const before = await camera(page)
      await locate(page).click()
      await expect(said(page).getByText(message)).toBeVisible()
      expect(await camera(page)).toEqual(before)
      expect(await hasDot(page)).toBe(false)
      await expect(locate(page)).toHaveAttribute('aria-pressed', 'false')
    })
  }

  test('gives up when nothing ever answers, and can be pressed again', async ({ page }) => {
    await page.clock.install()
    await answer(page, 'none')
    await open(page)
    await locate(page).click()
    await page.clock.fastForward(61_000)
    await expect(said(page)).toHaveText('Location request timed out')
    await locate(page).click()
    await expect(said(page)).toHaveText('Finding your location')
  })

  test('says it is not available on a page that is not secure', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'isSecureContext', { value: false })
    })
    await allow(page)
    await open(page)
    await locate(page).click()
    await expect(said(page)).toHaveText('Location not available')
    expect(await hasDot(page)).toBe(false)
  })

  test('stays further out with a poor accuracy', async ({ page }) => {
    await allow(page, { ...EXACT, accuracy: 8000 })
    await open(page)
    await locate(page).click()
    await expect.poll(async () => (await camera(page)).zoom).toBeLessThan(11)
    await dotInView(page)
  })

  test('keeps the dot clear of a legend that fills the middle of a small phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    // The corner of its cell furthest down the screen.
    const low = { latitude: 42.6351, longitude: 0.657, accuracy: 25 }
    await allow(page, low)
    await open(page, '/?view=slope')
    await expect(page.locator(LEGEND)).toBeVisible()
    await locate(page).click()
    await dotInView(page, low)
  })

  test('the exact position goes nowhere', async ({ page }) => {
    const sent: string[] = []
    page.context().on('request', (request) => {
      sent.push(`${request.url()} ${request.postData() ?? ''}`)
    })
    page.on('console', (message) => sent.push(message.text()))
    await page.route('https://photon.komoot.io/**', (route) =>
      route.fulfill({ json: { type: 'FeatureCollection', features: [] } }),
    )
    await allow(page)
    await open(page)
    await locate(page).click()
    await dotInView(page)

    const check = async () => {
      const kept = await page.evaluate(() =>
        JSON.stringify([
          location.href,
          { ...localStorage },
          { ...sessionStorage },
          document.cookie,
          history.state,
        ]),
      )
      for (const leak of LEAKS) {
        expect(kept).not.toMatch(leak)
        expect(sent.filter((line) => leak.test(line))).toEqual([])
      }
    }
    // The address has been written, and it says the rounded centre.
    await expect.poll(() => new URL(page.url()).hash).toContain('/42.64/0.66')
    await check()
    // Nor after the map moves on, a search, a view with a copied link and a reload.
    await tilt(page).click()
    const search = page.getByRole('combobox', { name: 'Search places' })
    // The key opens it on every screen.
    await page.keyboard.press('/')
    await expect(search).toBeFocused()
    await search.fill('Aneto')
    await expect.poll(() => sent.some((line) => line.includes('photon'))).toBe(true)
    await search.press('Escape')
    await search.press('Escape')
    await pickView(page, 'Filter')
    await check()
    await page.reload()
    await ready(page)
    expect(await hasDot(page)).toBe(false)
    await check()
  })

  test('lets the flight to the position end when 3D is pressed on the way', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await allow(page)
    await open(page, '/#8/46/10')
    await locate(page).click()
    await expect.poll(async () => (await camera(page)).moving).toBe(true)
    await tilt(page).click()
    await expect.poll(async () => (await camera(page)).pitch).toBeCloseTo(60, 1)
    expect((await camera(page)).zoom).toBeCloseTo(12, 1)
  })

  test('keeps the dot clear of an open panel', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await allow(page)
    await open(page, '/?view=filter#8/46/10')
    await openFilter(page)
    await locate(page).click()
    // It goes down as the map flies.
    await expect(page.locator('.view-sheet')).toHaveAttribute('data-at', 'low')
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(11)
    await dotInView(page)
    // The glacier note makes the sheet taller, and the map moves for it: it is still there.
    await expect(page.getByText('Glacier in or near this view')).toBeVisible()
    await dotInView(page)
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'true')
    // Not after a flight of the app's to a place near by, at the same zoom.
    await page.evaluate(() => {
      const map = window.__ubacMap
      const { lng, lat } = map?.getCenter() ?? { lng: 0, lat: 0 }
      map?.easeTo({ center: [lng + 0.01, lat], duration: 100 }, { ubacFlight: {} })
    })
    await expect(locate(page)).toHaveAttribute('aria-pressed', 'false')
  })

  test('@real-map the dot lies on the relief and stays in view', async ({ page }) => {
    await allow(page)
    await open(page, '/#8/46/10/0/60')
    await locate(page).click()
    await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(11)
    expect((await camera(page)).pitch).toBeCloseTo(60, 1)
    await dotInView(page, EXACT, true)
    // The hollow ring shows only while the terrain covers the dot.
    await expect
      .poll(() =>
        page.locator('.search-marker').evaluate((ring) => {
          const covered = ring.classList.contains('maplibregl-marker-covered')
          return (ring as HTMLElement).style.opacity === (covered ? '1' : '0')
        }),
      )
      .toBe(true)
    await locate(page).click()
    await expect(page.locator('.search-marker')).toHaveCount(0)
  })
})

const SIZES = [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 844, height: 390 },
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 568, height: 320 },
]

async function box(locator: Locator) {
  const found = await locator.boundingBox()
  if (!found) throw new Error(`not on the page: ${locator}`)
  return found
}

/** Neither of the two buttons overlaps anything of the chrome that is on screen. */
async function clear(page: Page, others: string[]) {
  for (const button of [tilt(page), locate(page)]) {
    const a = await box(button)
    expect(Math.min(a.width, a.height)).toBeGreaterThanOrEqual(48)
    for (const selector of others) {
      const other = page.locator(selector).first()
      if (!(await other.isVisible())) continue
      const b = await box(other)
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y
      expect.soft(apart, `${selector} ${JSON.stringify([a, b])}`).toBe(true)
    }
  }
}

for (const size of SIZES) {
  test(`fits the screen at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 900),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await mockBulletin(page)
    await allow(page)
    await open(page)
    const chrome = [
      '.view-picker__button',
      '.draw-line',
      '.open-track',
      size.width > 720 ? '.search__field' : '.search__open',
      '.compass',
      '.maplibregl-ctrl-attrib-button',
      LEGEND,
      ...switcher(size.width),
      '.filter',
      '.track-panel',
    ]
    await clear(page, chrome)
    const places = async () =>
      Promise.all([tilt(page), locate(page), page.locator('.compass')].map(box))
    const before = await places()
    await locate(page).click()
    await dotInView(page)
    expect(await places()).toEqual(before)
    await tilt(page).click()
    expect(await places()).toEqual(before)

    // The search open: on a phone it covers the row, and the buttons with it.
    if (size.width <= 720) {
      // By its key: a tap on the button can close the field again when a frame is slow.
      await page.keyboard.press('/')
      await expect(page.getByRole('combobox', { name: 'Search places' })).toBeFocused()
      await expect(tilt(page)).toBeHidden()
      await page.locator('.search__back').click()
    }

    // Each legend, which has its own height.
    const views = size.height <= 500 ? (['Slope', 'Avalanche'] as const) : (['Slope'] as const)
    for (const view of views) {
      await pickView(page, view)
      await expect(page.locator(LEGEND)).toBeVisible()
      await clear(page, chrome)
    }

    // The filter, open and then folded.
    await pickView(page, 'Filter')
    // Where the open panel puts the compass away, the buttons go with it.
    if (size.height <= 500) await expect(tilt(page)).toBeHidden()
    // The sheet of a phone goes over them as it rises.
    else if (!inSheet(page)) await clear(page, chrome)
    await closeFilter(page)
    await clear(page, chrome)

    // A line's panel.
    await pickView(page, 'Relief')
    await page.locator('input[type="file"]').setInputFiles({
      name: 'line.gpx',
      mimeType: 'application/gpx+xml',
      buffer: Buffer.from(
        '<gpx version="1.1" creator="t"><trk><trkseg><trkpt lat="42.63" lon="0.65"/><trkpt lat="42.64" lon="0.66"/></trkseg></trk></gpx>',
      ),
    })
    await expect(page.getByRole('region', { name: 'Open track' })).toBeVisible()
    // On a short upright phone the panel of a line takes that row, over the sheet (spec 022).
    if (size.width <= 720 && size.height > 500 && size.height <= 640) {
      await expect(tilt(page)).toBeHidden()
      await expect(locate(page)).toBeHidden()
    } else await clear(page, chrome)
  })

  test(`its message covers no button at ${size.width}x${size.height}`, {
    tag: sizeTag(size.width < 900),
  }, async ({ page }) => {
    await page.setViewportSize(size)
    await answer(page, 1)
    await open(page)
    await locate(page).click()
    const message = said(page).locator('p')
    await expect(message).toBeVisible()
    const a = await box(message)
    expect(a.x).toBeGreaterThanOrEqual(0)
    expect(a.x + a.width).toBeLessThanOrEqual(size.width)
    for (const other of [tilt(page), locate(page), page.locator('.compass')]) {
      const b = await box(other)
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y
      expect(apart, JSON.stringify([a, b])).toBe(true)
    }
  })
}
