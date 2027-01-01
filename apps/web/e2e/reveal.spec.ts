import { pickView, stretchRevealLimit } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'real' })

/** The colours of a view come all at once (spec 009). */

// Inside the Aneto tiles of the slope fixture, so that the legend settles on "covered".
const ANETO = '#15/42.6314/0.6563'

/** Holds the slope archive back until `open` is called. */
async function holdSlope(page: Page) {
  let open = () => {}
  const gate = new Promise<void>((resolve) => {
    open = resolve
  })
  await page.route('**/slope-data/**', async (route) => {
    await gate
    // The page may be gone by the time a request that was never opened is let through.
    await route.continue().catch(() => {})
  })
  return () => open()
}

async function start(page: Page, hash = ANETO) {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

/** 0 while the colours are held; undefined once they show. */
const opacity = (page: Page) =>
  page.evaluate(() => window.__ubacMap?.getPaintProperty('slope', 'raster-opacity'))
/**
 * Counts how many times the colours are held from now on. On a slow runner they can be held and
 * shown again before the test reads the opacity.
 */
async function countHolds(page: Page) {
  await page.evaluate(() => {
    const map = window.__ubacMap
    if (!map) throw new Error('map is not exposed')
    document.body.dataset.holds = '0'
    const set = map.setPaintProperty.bind(map)
    map.setPaintProperty = (...args) => {
      if (args[0] === 'slope' && args[1] === 'raster-opacity' && args[2] === 0) {
        document.body.dataset.holds = String(Number(document.body.dataset.holds) + 1)
      }
      return set(...args)
    }
  })
  return () => expect(page.locator('body')).not.toHaveAttribute('data-holds', '0')
}
const loading = (page: Page) => page.locator('.legend__loading')

/** Warm pixels of the map as it is drawn: the slope classes, over a grey terrain. */
const painted = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.once('render', () => {
          const canvas = document.createElement('canvas')
          canvas.width = map.getCanvas().width
          canvas.height = map.getCanvas().height
          const context = canvas.getContext('2d')
          if (!context) throw new Error('no 2d context')
          context.drawImage(map.getCanvas(), 0, 0)
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
          let warm = 0
          for (let i = 0; i < data.length; i += 4) {
            if ((data[i] ?? 0) - (data[i + 2] ?? 0) > 100) warm++
          }
          resolve(warm)
        })
        map.triggerRepaint()
      }),
  )
/** The picture of the map that fades over the colours as they come in. */
const veil = (page: Page) => page.locator('canvas.reveal-fade')

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
  await mockDem(page)
})

test.describe('colours come all at once', () => {
  test('are held while tiles are missing, and the legend says so without moving', async ({
    page,
  }) => {
    const open = await holdSlope(page)
    await stretchRevealLimit(page)
    await start(page)
    await pickView(page, 'Slope')
    await expect(loading(page)).toHaveText('Loading colours')
    expect(await opacity(page)).toBe(0)

    // Taking the words away must not move anything else in the legend. Only the title, which holds
    // them, is narrower. Both measures in one go, so that nothing else changes in between.
    const [withWords, without] = await loading(page).evaluate((words) => {
      const boxes = () =>
        [
          ...document.querySelectorAll(
            '.legend, .legend *:not(.legend__title, .legend__loading), .view-sheet, .view-sheet *:not(.legend__loading, .view-sheet__aside)',
          ),
        ].map((el) => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return [el.className, x, y, width, height].join(' ')
        })
      const before = boxes()
      const text = words.textContent
      words.textContent = ''
      const after = boxes()
      words.textContent = text
      return [before, after]
    })
    expect(without).toEqual(withWords)

    open()
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    await expect(loading(page)).toHaveText('')
  })

  test('are on the 3D terrain once they are in, after one fade', async ({ page }) => {
    await start(page)
    // The fade lasts 0.3 s and can be over before a slow runner looks, so each one is counted.
    await page.evaluate(() => {
      new MutationObserver((records) => {
        for (const { addedNodes } of records) {
          for (const node of addedNodes) {
            if (!(node instanceof HTMLCanvasElement) || !node.matches('.reveal-fade')) continue
            document.body.dataset.fades = String(Number(document.body.dataset.fades ?? 0) + 1)
          }
        }
      }).observe(document.body, { subtree: true, childList: true })
    })
    await pickView(page, 'Slope')
    await expect(page.locator('body')).toHaveAttribute('data-fades', '1', { timeout: 60_000 })
    await expect(veil(page)).toHaveCount(0)
    await expect.poll(() => painted(page)).toBeGreaterThan(1000)
  })

  test('are on the terrain after a region flight', async ({ page }) => {
    await start(page)
    await pickView(page, 'Slope')
    await expect.poll(() => painted(page), { timeout: 60_000 }).toBeGreaterThan(1000)
    await page.evaluate(() => {
      const target = { center: [0.6563, 42.6314] as [number, number], zoom: 14 }
      window.__ubacMap?.flyTo(
        { ...target, duration: 2000, essential: true },
        { ubacFlight: { ...target, pitch: 0, bearing: 0 } },
      )
    })
    expect(await opacity(page)).toBe(0)
    await expect.poll(() => painted(page)).toBeLessThan(100)
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    await expect.poll(() => painted(page)).toBeGreaterThan(1000)
  })

  test('show what there is after a limit, and the legend goes on saying it', async ({ page }) => {
    await holdSlope(page)
    await start(page)
    const held = await countHolds(page)
    await pickView(page, 'Slope')
    await held()
    await expect.poll(() => opacity(page), { timeout: 20_000 }).toBeUndefined()
    await expect(loading(page)).toHaveText('Loading colours')
  })

  test('that fail to load are said to be incomplete, not loaded', async ({ page }) => {
    await page.route('**/slope-data/**', (route) => route.abort())
    await start(page)
    await pickView(page, 'Slope')
    await expect(loading(page)).toHaveText('Colours incomplete', { timeout: 30_000 })
  })

  // Only a computer has the zone switcher that starts such a flight.
  test('are held during a region flight, and a hand on the map hides nothing', {
    tag: '@computer-size',
  }, async ({ page }) => {
    await start(page, '')
    await pickView(page, 'Slope')
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    const held = await countHolds(page)
    await page.locator('.segmented label', { hasText: 'Pyrenees' }).click()
    await held()
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()

    const canvas = page.locator('.maplibregl-canvas')
    const box = await canvas.boundingBox()
    if (!box) throw new Error('no canvas')
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 3, { steps: 5 })
    expect(await opacity(page)).toBeUndefined()
    await page.mouse.up()
  })

  test('come without a fade under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await start(page)
    await pickView(page, 'Slope')
    await expect.poll(() => opacity(page), { timeout: 60_000 }).toBeUndefined()
    expect(await veil(page).count()).toBe(0)
  })
})

/** Which hillshade layers show: the plain one and, where the style has it, the finer one. */
const shadings = (page: Page) =>
  page.evaluate(() => {
    const map = window.__ubacMap
    const shown = (id: string) =>
      map?.getLayer(id) ? map.getLayoutProperty(id, 'visibility') !== 'none' : null
    return [shown('hillshade'), shown('hillshade-sharp')]
  })

/** Pixels of the drawn map lit well above the night background: the shading of the relief. */
const lit = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const map = window.__ubacMap
        if (!map) throw new Error('map is not exposed')
        map.once('render', () => {
          const canvas = document.createElement('canvas')
          canvas.width = map.getCanvas().width
          canvas.height = map.getCanvas().height
          const context = canvas.getContext('2d')
          if (!context) throw new Error('no 2d context')
          context.drawImage(map.getCanvas(), 0, 0)
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
          let count = 0
          for (let i = 0; i < data.length; i += 4) {
            if ((data[i + 1] ?? 0) > 30) count++
          }
          resolve(count)
        })
        map.triggerRepaint()
      }),
  )

test.describe('sharper relief on a dense screen', () => {
  // A small window: CI draws without a GPU, and at two pixels per pixel a large one takes minutes.
  test.use({ deviceScaleFactor: 2, viewport: { width: 800, height: 500 } })
  test('takes over once the map is still, except on a phone', async ({ page, isMobile }) => {
    await start(page)
    if (isMobile) return expect(await shadings(page)).toEqual([true, null])
    await expect.poll(() => shadings(page), { timeout: 120_000 }).toEqual([false, true])
    await page.locator('.segmented label', { hasText: 'Pyrenees' }).click()
    await expect.poll(() => shadings(page)).toEqual([true, false])
    await expect.poll(() => shadings(page), { timeout: 120_000 }).toEqual([false, true])
  })
  test('still shades the terrain once it has taken over', async ({ page, isMobile }) => {
    test.skip(isMobile, 'phones keep the coarse shading')
    await start(page, '#12.6/42.6315/0.6565/0/55')
    await expect.poll(() => shadings(page), { timeout: 120_000 }).toEqual([false, true])
    // Night background and names alone are a few pixels in a hundred.
    const size = await page.evaluate(() => {
      const canvas = window.__ubacMap?.getCanvas()
      return (canvas?.width ?? 0) * (canvas?.height ?? 0)
    })
    await expect.poll(() => lit(page)).toBeGreaterThan(size / 5)
  })
})

test('a screen with one pixel per CSS pixel keeps the shading as it was', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the phone profile is a dense screen')
  await start(page)
  expect(await shadings(page)).toEqual([true, null])
})
