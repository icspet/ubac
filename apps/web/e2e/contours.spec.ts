import { pickView, viewList, viewPicker } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { at, mockSlopedDem } from './sloped-dem'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

const contours = (page: Page) => page.getByRole('switch', { name: 'Contour lines' })

async function open(page: Page, hash = '') {
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
}

const layers = (page: Page) =>
  page.evaluate(() =>
    (window.__ubacMap?.getLayersOrder() ?? []).filter((id) => id.startsWith('ubac-contour')),
  )

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test('is a switch under the views, off at first, that moves nothing and is kept', async ({
  page,
}) => {
  const scripts: string[] = []
  page.on('request', (request) => {
    if (/contour/i.test(request.url())) scripts.push(request.url())
  })
  await open(page)
  await viewPicker(page).click()
  await expect(contours(page)).toHaveAttribute('aria-checked', 'false')
  // Not one of the views: exactly one of those is on.
  await expect(viewList(page).getByRole('switch')).toHaveCount(0)
  expect(scripts).toEqual([])
  expect(await layers(page)).toEqual([])

  const boxes = () =>
    page
      .locator('.view-picker__option')
      .evaluateAll((all) => all.map((el) => JSON.stringify(el.getBoundingClientRect())))
  const before = await boxes()
  expect((await contours(page).boundingBox())?.height).toBeGreaterThan(47.99)

  // From the keyboard: past the five views.
  for (let i = 0; i < 5; i++) await page.keyboard.press('Tab')
  await expect(contours(page)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(contours(page)).toHaveAttribute('aria-checked', 'true')
  await expect(contours(page)).toBeVisible()
  expect(await boxes()).toEqual(before)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
  await expect.poll(() => layers(page)).toHaveLength(3)

  await page.reload()
  await page.locator('[data-map-ready]').waitFor()
  await expect.poll(() => layers(page)).toHaveLength(3)
  expect(page.url()).not.toContain('contour')
  await pickView(page, 'Slope')
  await viewPicker(page).click()
  await expect(contours(page)).toHaveAttribute('aria-checked', 'true')
  await contours(page).click()
  await expect.poll(() => layers(page)).toEqual([])
})

test('leaves the list whole on small screens', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'phone layouts')
  for (const [width, height] of [
    [390, 844],
    [320, 568],
    [844, 390],
  ] as const) {
    await page.setViewportSize({ width, height })
    await open(page)
    await viewPicker(page).click()
    await expect(contours(page)).toBeInViewport({ ratio: 1 })
    await expect(viewList(page).getByRole('button', { name: 'Relief' })).toBeInViewport({
      ratio: 1,
    })
    const list = page.locator('#view-picker-list')
    expect(await list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBe(0)
  }
})

test('draws the lines of the elevation data, under the names', { tag: '@real-map' }, async ({
  page,
}) => {
  // One tile of invented relief at z13 and nothing around it.
  await mockDem(page)
  await mockSlopedDem(page)
  const [lng, lat] = at(256)
  await open(page, `#14.5/${lat}/${lng}`)
  await viewPicker(page).click()
  await contours(page).click()

  const drawn = () =>
    page.evaluate(() =>
      (window.__ubacMap?.queryRenderedFeatures({ layers: ['ubac-contour-line'] }) ?? []).map(
        (f) => f.properties.ele as number,
      ),
    )
  await expect.poll(async () => (await drawn()).length).toBeGreaterThan(10)
  for (const ele of await drawn()) {
    expect(ele % 20).toBe(0)
    expect(ele).toBeGreaterThan(0)
  }
  // No data south of the tile: no line there.
  const south = await page.evaluate(
    ([lng, lat]) => {
      const map = window.__ubacMap
      if (!map) return -1
      const top = map.project([lng as number, lat as number]).y + 8
      const { width, height } = map.getCanvas().getBoundingClientRect()
      return map.queryRenderedFeatures(
        [
          [0, top],
          [width, height],
        ],
        { layers: ['ubac-contour-line'] },
      ).length
    },
    at(512),
  )
  expect(south).toBe(0)
  const order = await page.evaluate(() => window.__ubacMap?.getLayersOrder() ?? [])
  const firstName = order.findIndex((id) => id.startsWith('mountain-') || id.includes('place'))
  expect(order.indexOf('ubac-contour-label')).toBeLessThan(firstName)
  expect(order.indexOf('ubac-contour-line')).toBeGreaterThan(order.indexOf('slope'))
})
