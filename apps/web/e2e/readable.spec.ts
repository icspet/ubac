import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, LEGEND, type Page, switcher, test } from './test'

test.use({ map: 'real' })

// Card #153: the whole screen with terrain, from committed fixtures only (DEM, slope, labels).
const VIEW = '/#12/42.6314/0.6564/0/45'

/** Opens the Aneto with the terrain drawn and, if asked, the slope layer on. */
async function openTerrain(page: Page, slope: boolean) {
  await mockMapterhorn(page)
  await mockDem(page)
  await page.addInitScript(
    (on) => window.localStorage.setItem('ubac:layer:slope', on),
    slope ? '1' : '0',
  )
  await page.goto(VIEW)
  await page.locator('[data-map-ready]').waitFor()
  if (slope) {
    await expect(page.locator('#slope-legend')).toHaveAttribute('data-source', 'known')
  }
  await page.waitForFunction(() => window.__ubacMap?.loaded(), undefined, { timeout: 60_000 })
}

/** Share of the map, chrome hidden, that is close to black (r + g + b under 75). */
async function darkShare(page: Page): Promise<number> {
  const png = await page.screenshot({
    style: '.map ~ *, .maplibregl-control-container { visibility: hidden }',
  })
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no 2d context')
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    let dark = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if ((pixels[i] ?? 0) + (pixels[i + 1] ?? 0) + (pixels[i + 2] ?? 0) < 75) dark++
    }
    return dark / (pixels.length / 4)
  }, png.toString('base64'))
}

type Box = { x: number; y: number; width: number; height: number }
const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test.describe('readable map', () => {
  test('shadowed terrain is not painted black', async ({ page }) => {
    await openTerrain(page, false)
    expect(await darkShare(page)).toBeLessThan(0.35)
  })

  for (const slope of [false, true]) {
    const state = slope ? 'on' : 'off'
    test(`terrain with slope ${state} matches the visual baseline`, async ({ page }) => {
      await openTerrain(page, slope)
      // The credit folds a few seconds after the map loads: picture the lasting state.
      await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toBeHidden({ timeout: 30_000 })
      await expect(page).toHaveScreenshot(`terrain-slope-${state}.png`)
    })
  }

  test('the attribution never covers a control on a 390 px phone', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phone layout')
    await page.setViewportSize({ width: 390, height: 844 })
    await openTerrain(page, true)
    const attribution = page.locator('.maplibregl-ctrl-attrib')
    const others = [
      page.locator('.view-sheet__head'),
      page.locator('.compass'),
      page.locator('.chrome--top'),
    ]
    const expectClear = async () => {
      const box = await attribution.boundingBox()
      if (!box) throw new Error('the attribution is not on screen')
      for (const other of others) {
        const b = await other.boundingBox()
        if (!b) throw new Error('control without a box')
        expect(overlap(box, b), `${JSON.stringify(box)} over ${JSON.stringify(b)}`).toBe(false)
      }
    }
    // Folds to the button alone, and the text is one tap away.
    const text = attribution.locator('.maplibregl-ctrl-attrib-inner')
    await expect(text).toBeHidden({ timeout: 30_000 })
    await expectClear()
    await attribution.locator('.maplibregl-ctrl-attrib-button').click()
    await expect(text).toBeVisible()
    await expect(text).toContainText('Mapterhorn')
    await expect(text).toContainText('CC BY 4.0')
    await expectClear()
  })

  for (const [width, height] of [
    [390, 844],
    [667, 375],
    // iPhone 13 held sideways, without and with the browser's bars.
    [844, 390],
    [844, 340],
  ] as const) {
    test(`the collapsed legend fits, clear of the controls, at ${width}x${height}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'phone layout')
      await page.setViewportSize({ width, height })
      await openTerrain(page, true)
      const legend = page.locator('#slope-legend')
      // Held upright it is the sheet: its link is read one height up.
      const upright = height > 500 && width <= 720
      // Whole, not scrolled out of the legend or the screen.
      for (const text of [
        '30–35°',
        '35–40°',
        '40–45°',
        '45° and over',
        'Slope is not avalanche danger.',
        ...(upright ? [] : ['Avalanche bulletins']),
      ]) {
        await expect(legend.getByText(text, { exact: true })).toBeInViewport({ ratio: 1 })
      }
      const box = await page.locator(LEGEND).boundingBox()
      if (!box) throw new Error('the legend is not on screen')
      for (const selector of [
        ...switcher(width),
        '.maplibregl-ctrl-attrib',
        '.compass',
        '.view-picker__button',
        width > 720 ? '.search__field' : '.search__open',
      ]) {
        const other = await page.locator(selector).boundingBox()
        if (!other) throw new Error(`${selector} is not on screen`)
        expect(overlap(box, other), `the legend covers ${selector}`).toBe(false)
      }
      if (!upright) return
      await page.getByRole('button', { name: 'Change the height of the panel' }).press('ArrowUp')
      await expect(legend.getByText('Avalanche bulletins')).toBeInViewport({ ratio: 1 })
    })
  }

  test('the attribution never covers the view switcher on a desktop', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'desktop layout')
    await openTerrain(page, true)
    const attribution = await page.locator('.maplibregl-ctrl-attrib').boundingBox()
    const switcher = await page.locator('.segmented').boundingBox()
    if (!attribution || !switcher) throw new Error('control without a box')
    expect(overlap(attribution, switcher), JSON.stringify([attribution, switcher])).toBe(false)
  })

  test('the description is in English and the phone search button has a surface', async ({
    page,
    isMobile,
  }) => {
    await page.goto('/')
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      'Read the mountain before you go. 3D map for freeride and ski touring in Europe.',
    )
    if (!isMobile) return
    const background = await page
      .getByRole('button', { name: 'Search' })
      .evaluate((el) => getComputedStyle(el).backgroundColor)
    expect(background).not.toBe('rgba(0, 0, 0, 0)')
  })
})
