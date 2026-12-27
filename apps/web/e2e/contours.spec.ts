import { writePmtiles } from '../../../packages/slope-build/src/pmtiles-writer'
import { noisyCanvas } from './canvas-noise'
import { pickView, VIEWS, viewList, viewPicker } from './map-views'
import { mockMapterhorn, serveRanges } from './mapterhorn-mock'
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
  // Once the list has finished growing in.
  await page
    .locator('#view-picker-list')
    .evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  const before = await boxes()
  // Europe is too far out for the lines.
  await expect(contours(page)).toContainText('Zoom in')
  expect((await contours(page).boundingBox())?.height).toBeGreaterThan(47.99)

  // From the keyboard: past the views.
  for (const _ of VIEWS) await page.keyboard.press('Tab')
  await expect(contours(page)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(contours(page)).toHaveAttribute('aria-checked', 'true')
  await expect(contours(page)).toBeVisible()
  expect(await boxes()).toEqual(before)
  await expect(viewPicker(page)).toHaveAccessibleName('Map view: Relief')
  await expect.poll(() => layers(page)).toHaveLength(2)

  await page.reload()
  await page.locator('[data-map-ready]').waitFor()
  await expect.poll(() => layers(page)).toHaveLength(2)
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
  // One tile of invented relief at z13 and nothing around it: the planet has another place only.
  const elsewhere = writePmtiles([{ z: 12, x: 0, y: 0, data: new Uint8Array(1) }], {
    metadata: { name: 'Elsewhere' },
  })
  await page.route('https://download.mapterhorn.com/planet.pmtiles', (route) =>
    serveRanges(route, elsewhere),
  )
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
  const south = await page.evaluate(([lng, lat]) => {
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
  }, at(512))
  expect(south).toBe(0)
  const order = await page.evaluate(() => window.__ubacMap?.getLayersOrder() ?? [])
  const firstName = order.findIndex((id) => /^mountain-(valley|range|peak)/.test(id))
  expect(order.indexOf('ubac-contour-label')).toBeLessThan(firstName)
  expect(order.indexOf('ubac-contour-line')).toBeGreaterThan(order.indexOf('slope'))
})

test('stays under the line the user draws, whichever comes first', async ({ page }) => {
  await open(page, '#13/42.63/0.65')
  const toggle = async () => {
    await viewPicker(page).click()
    await contours(page).click()
    await page.keyboard.press('Escape')
  }
  const over = () =>
    page.evaluate(() => {
      const order = window.__ubacMap?.getLayersOrder() ?? []
      const at = (id: string) => order.indexOf(id)
      const line = at('ubac-contour-line')
      return line >= 0 && line < at('basemap-water') && line < at('ubac-track-casing')
    })
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 }
  await page.mouse.click(width * 0.4, height * 0.45)
  await page.mouse.click(width * 0.6, height * 0.5)
  await expect
    .poll(() => page.evaluate(() => Boolean(window.__ubacMap?.getLayer('ubac-track-line'))))
    .toBe(true)
  // The line first, then the contours.
  await toggle()
  await expect.poll(over).toBe(true)
  const others = () =>
    page.evaluate(() =>
      (window.__ubacMap?.getLayersOrder() ?? []).filter((id) => !id.startsWith('ubac-contour')),
    )
  const order = await others()
  // Off and on again: nothing else changes place.
  await toggle()
  await expect.poll(() => layers(page)).toEqual([])
  expect(await others()).toEqual(order)
  await toggle()
  await expect.poll(over).toBe(true)
  expect(await others()).toEqual(order)
  await toggle()
  await expect.poll(() => layers(page)).toEqual([])
  // The contours first, then a new line.
  await page.reload()
  await page.locator('[data-map-ready]').waitFor()
  await toggle()
  await expect.poll(() => layers(page)).toHaveLength(2)
  await page.getByRole('button', { name: 'Draw', exact: true }).click()
  await page.mouse.click(width * 0.4, height * 0.45)
  await page.mouse.click(width * 0.6, height * 0.5)
  await expect.poll(over).toBe(true)
})

test('takes its colour from the view, and says nothing of zoom close up', async ({ page }) => {
  await open(page, '#13/42.63/0.65')
  await viewPicker(page).click()
  await contours(page).click()
  await expect(contours(page)).not.toContainText('Zoom in')
  const colour = () =>
    page.evaluate(() => {
      const map = window.__ubacMap
      if (!map?.getLayer('ubac-contour-line')) return undefined
      return map.getPaintProperty('ubac-contour-line', 'line-color')
    })
  await expect.poll(colour).toBeTruthy()
  const light = await colour()
  await viewList(page).getByRole('button', { name: 'Slope' }).click()
  await expect.poll(colour).not.toBe(light)
  await pickView(page, 'Relief')
  await expect.poll(colour).toBe(light)
})

test('says that lines are missing where their elevation cannot be read', async ({ page }) => {
  await noisyCanvas(page, { noFrames: true })
  await mockSlopedDem(page)
  const [lng, lat] = at(256)
  await open(page, `#14.5/${lat}/${lng}`)
  await viewPicker(page).click()
  await page
    .locator('#view-picker-list')
    .evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)))
  const before = await contours(page).boundingBox()
  await contours(page).click()
  await expect(contours(page)).toContainText('Some missing')
  expect(await contours(page).boundingBox()).toEqual(before)
  await contours(page).click()
  await expect(contours(page)).not.toContainText('Some missing')
})
