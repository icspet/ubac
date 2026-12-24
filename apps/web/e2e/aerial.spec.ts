import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { COLOURS, mockAerial, PHOTO_URL } from './aerial-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))
const FORBIDDEN = /\bsafe|segur|sense risc|risk.free|recommended|\beasy\b|good conditions/i
const NOTE = "Photo from a past flight, not today's snow. Dates vary by place."

const ANETO = '#13/42.6314/0.6564'
/** On the border by Vignemale: Spain to the south, France to the north. */
const VIGNEMALE = '#12/42.774/-0.147'
const CHAMONIX = '#12/45.88/6.87'

const legend = (page: Page) => page.getByRole('region', { name: 'Aerial legend' })
const credit = (page: Page) => page.locator('.maplibregl-ctrl-attrib-inner')
const retry = (page: Page) => legend(page).getByRole('button', { name: 'Try again' })
const jump = (page: Page, lng: number, lat: number, zoom: number) =>
  page.evaluate((to) => window.__ubacMap?.jumpTo(to), {
    center: [lng, lat] as [number, number],
    zoom,
  })
const loaded = (page: Page) => page.waitForFunction(() => window.__ubacMap?.loaded())

async function open(page: Page, hash = ANETO) {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test.describe('aerial view', () => {
  test('asks for no photo in any other view, and sends neither cookie nor address', async ({
    page,
    context,
  }) => {
    const mock = await mockAerial(page)
    const requests: string[] = []
    context.on('request', (request) => {
      if (PHOTO_URL.test(request.url())) requests.push(request.url())
    })
    await open(page)
    await page.evaluate(() => {
      // biome-ignore lint/suspicious/noDocumentCookie: a cookie that must not travel.
      document.cookie = 'ubac-test=1'
    })
    for (const view of ['Slope', 'Elevation', 'Filter', 'Avalanche', 'Relief'] as const) {
      await pickView(page, view)
    }
    await loaded(page)
    expect(requests).toEqual([])
    await pickView(page, 'Aerial')
    await expect.poll(() => mock.asked.length).toBeGreaterThan(0)
    await loaded(page)
    for (const { headers } of mock.asked) {
      expect(headers.cookie).toBeUndefined()
      expect(headers.referer).toBeUndefined()
    }
    await pickView(page, 'Relief')
    const before = requests.length
    await jump(page, -0.147, 42.774, 12)
    await loaded(page)
    expect(requests.length).toBe(before)
  })

  test('says what the photo is, and credits only the services in view', async ({ page }) => {
    await mockAerial(page)
    await open(page)
    await pickView(page, 'Aerial')
    await expect(legend(page)).toContainText(NOTE)
    await expect(legend(page)).toContainText('Photo: PNOA (Spain).')
    await expect(credit(page)).toContainText('PNOA CC BY 4.0 scne.es')
    await expect(credit(page)).not.toContainText(/ICGC|IGN France/)
    expect(await legend(page).innerText()).not.toMatch(FORBIDDEN)

    // The middle of Andorra, near enough for no border to be in view.
    await jump(page, 1.55, 42.55, 14)
    await expect(legend(page)).toContainText('Photo: ICGC (Andorra).')
    await expect(credit(page)).toContainText('ICGC base map')
    await expect(credit(page)).not.toContainText('PNOA')

    await jump(page, -0.147, 42.774, 12)
    await expect(legend(page)).toContainText('Photo: PNOA (Spain), IGN (France).')
    await expect(credit(page)).toContainText('IGN France, ORTHOPHOTOS')

    await pickView(page, 'Relief')
    await expect(credit(page)).not.toContainText(/PNOA|IGN France|ICGC base/)
  })

  test('is in the address of the page', async ({ page }) => {
    await mockAerial(page)
    await open(page, `?view=aerial${ANETO}`)
    await expect(legend(page)).toBeVisible()
    await pickView(page, 'Relief')
    await pickView(page, 'Aerial')
    await expect(page).toHaveURL(/view=aerial/)
  })

  test('says where there is no photo, and to zoom in from far away', async ({ page }) => {
    const mock = await mockAerial(page)
    await open(page, CHAMONIX)
    await pickView(page, 'Aerial')
    await expect(legend(page).getByRole('status')).toHaveText('No aerial photo here')
    await loaded(page)
    expect(mock.asked).toEqual([])
    await jump(page, 0.66, 42.63, 6)
    await expect(legend(page).getByRole('status')).toHaveText('Zoom in to see the photo')
    await loaded(page)
    expect(mock.asked).toEqual([])
    await expect(retry(page)).toHaveCount(0)
  })

  test('says it is loading without moving a control', async ({ page }) => {
    const mock = await mockAerial(page)
    const release = mock.hold()
    await open(page)
    await pickView(page, 'Aerial')
    const words = legend(page).locator('.legend__loading')
    await expect(words).toHaveText('Loading photo')
    const boxes = () =>
      Promise.all(
        ['.legend', '.legend__title', '.segmented', '.compass'].map(async (selector) => {
          const box = await page.locator(selector).first().boundingBox()
          return Object.values(box ?? {})
        }),
      )
    // Past the slide in of the legend, which is not the wait moving it.
    await legend(page).evaluate((box) => Promise.all(box.getAnimations().map((a) => a.finished)))
    const before = await boxes()
    release()
    await expect(words).toHaveText('')
    // Within half a pixel: the same box reads a fraction apart between two layouts.
    const moved = (await boxes()).flat().map((v, i) => Math.abs(v - (before.flat()[i] ?? 0)))
    expect(Math.max(...moved)).toBeLessThan(0.5)
    await expect(legend(page).getByRole('status')).toHaveText('')
  })

  test('says which service failed, keeps the others and tries again', async ({ page }) => {
    const mock = await mockAerial(page)
    mock.down.add('ign')
    await open(page, VIGNEMALE)
    await pickView(page, 'Aerial')
    await expect(legend(page).getByRole('status')).toHaveText(
      'Cannot load the photo from IGN (France).',
    )
    await expect.poll(() => mock.asked.some((a) => a.service === 'pnoa')).toBe(true)
    // Only what can be seen is named and credited.
    await expect(legend(page)).toContainText('Photo: PNOA (Spain).')
    await expect(credit(page)).not.toContainText('IGN France')
    mock.down.clear()
    const failed = mock.asked.length
    await retry(page).click()
    await expect(legend(page).getByRole('status')).toHaveText('')
    await expect(retry(page)).toHaveCount(0)
    expect(mock.asked.slice(failed).map((a) => a.service)).toContain('ign')
  })

  test('axe finds nothing in the legend', async ({ page }) => {
    const mock = await mockAerial(page)
    mock.down.add('pnoa')
    await open(page)
    await pickView(page, 'Aerial')
    await expect(retry(page)).toBeVisible()
    expect((await retry(page).boundingBox())?.height).toBeGreaterThan(47.99)
    const { violations } = await new AxeBuilder({ page }).include('.legend').analyze()
    expect(violations).toEqual([])
  })

  // The tallest the legend gets: every service failed, with its names and the button.
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [750, 342],
    [568, 320],
  ] as const) {
    test(`no control covers another at ${width}x${height}`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'phone layout')
      await page.setViewportSize({ width, height })
      const mock = await mockAerial(page)
      mock.down.add('pnoa').add('ign').add('icgc')
      await open(page, '#10/42.6/1.5')
      await pickView(page, 'Aerial')
      await expect(legend(page).getByRole('status')).toContainText('ICGC (Andorra)')
      await legend(page).evaluate((box) => Promise.all(box.getAnimations().map((a) => a.finished)))
      const controls = [
        '.brand',
        '.view-picker__button',
        '.open-track',
        width > 720 ? '.search__field' : '.search__open',
        '.compass',
        '.segmented',
        '.maplibregl-ctrl-attrib',
        '.legend',
      ]
      const boxes = await Promise.all(
        controls.map(async (selector) => {
          const found = await page.locator(selector).boundingBox()
          if (!found) throw new Error(`${selector} is not on screen`)
          return { selector, ...found }
        }),
      )
      await expect(legend(page)).toBeInViewport({ ratio: 1 })
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const covered =
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height
          expect(covered, JSON.stringify([a, b])).toBe(false)
        }
      }
    })
  }

  // SC-002: no service's tile covers another's side of the border.
  test('paints each side of the border with its own service', { tag: '@real-map' }, async ({
    page,
  }) => {
    await mockDem(page)
    await mockAerial(page)
    await open(page, VIGNEMALE)
    await pickView(page, 'Aerial')
    await page.evaluate(() => {
      const map = window.__ubacMap
      map?.setTerrain(null)
      for (const { id } of map?.getStyle().layers ?? []) {
        if (!id.startsWith('ubac-aerial') && id !== 'background') {
          map?.setLayoutProperty(id, 'visibility', 'none')
        }
      }
    })
    await page.addStyleTag({
      content: '.map ~ *, .maplibregl-control-container { visibility: hidden }',
    })
    const points = [
      // Either side of the Spanish and French border, then of Andorra's two.
      { at: [-0.147, 42.755], zoom: 12, by: 'pnoa' },
      { at: [-0.147, 42.805], zoom: 12, by: 'ign' },
      { at: [1.6, 42.55], zoom: 10, by: 'icgc' },
      { at: [1.3, 42.55], zoom: 10, by: 'pnoa' },
      { at: [1.6, 42.7], zoom: 10, by: 'ign' },
    ] as const
    for (const { at, zoom, by } of points) {
      await jump(page, at[0], at[1], zoom)
      await expect
        .poll(async () => {
          const png = (await page.screenshot({ scale: 'css' })).toString('base64')
          return page.evaluate(async (png) => {
            const image = await createImageBitmap(
              await (await fetch(`data:image/png;base64,${png}`)).blob(),
            )
            const canvas = new OffscreenCanvas(image.width, image.height)
            const context = canvas.getContext('2d')
            context?.drawImage(image, 0, 0)
            return [...(context?.getImageData(image.width / 2, image.height / 2, 1, 1).data ?? [])]
              .slice(0, 3)
              .map((v) => Math.round(v / 8))
          }, png)
        })
        .toEqual(COLOURS[by].map((v) => Math.round(v / 8)))
    }
  })

  test('legend matches the visual baseline', async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
    await mockDem(page)
    await mockAerial(page)
    await open(page, VIGNEMALE)
    await pickView(page, 'Aerial')
    await expect(legend(page)).toContainText('IGN (France)')
    await expect(legend(page).locator('.legend__loading')).toHaveText('')
    await expect(page).toHaveScreenshot('aerial-legend.png', { stylePath: screenshotCss })
  })
})
