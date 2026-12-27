import { mockBulletin } from './bulletin-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })

// The credit shows in full when the map opens, then folds behind an "i" that is always there:
// https://osmfoundation.org/wiki/Licence/Attribution_Guidelines
const text = (page: Page) => page.locator('.maplibregl-ctrl-attrib-inner')
const button = (page: Page) => page.locator('.maplibregl-ctrl-attrib-button')

async function open(page: Page) {
  await mockMapterhorn(page)
  await mockDem(page)
  await page.goto('/#12/42.6314/0.6564/0/45')
  await page.locator('[data-map-ready]').waitFor()
}

test.describe('map credit', () => {
  test('shows without interaction, then folds by itself and leaves the "i"', async ({ page }) => {
    await open(page)
    await expect(text(page)).toBeVisible()
    await expect(text(page)).toContainText('© Mapterhorn')
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await expect(button(page)).toBeVisible()
  })

  test('hovering the "i" shows it, a click keeps it, leaving folds it', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'a finger has no hover')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).hover()
    await expect(text(page)).toBeVisible()
    await button(page).click()
    await expect(text(page)).toBeVisible()
    // The pointer can reach the links.
    await text(page).getByRole('link').first().hover()
    await expect(text(page)).toBeVisible()
    await page.mouse.move(700, 450)
    await expect(text(page)).toBeHidden()
  })

  test('crossing it before its time does not fold it, dragging the map does', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'mouse')
    // The credit needs a loaded map to start its five seconds: hold the terrain back.
    let release = () => {}
    const held = new Promise<void>((resolve) => {
      release = resolve
    })
    await mockMapterhorn(page)
    await mockDem(page)
    await page.route('**/planet.pmtiles', async (route) => {
      await held
      await route.fallback()
    })
    await page.goto('/#12/42.6314/0.6564/0/45')
    await expect(text(page)).toBeVisible({ timeout: 30_000 })
    await button(page).hover()
    await page.mouse.move(700, 450)
    await expect(text(page)).toBeVisible()
    await page.mouse.down()
    await page.mouse.move(600, 400, { steps: 5 })
    await page.mouse.up()
    await expect(text(page)).toBeHidden({ timeout: 2_000 })
    release()
  })

  test('a click opens it when the map was used with the pointer on the "i"', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'mouse')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).hover()
    await page.locator('canvas.maplibregl-canvas').focus()
    await page.keyboard.press('ArrowRight')
    await expect(text(page)).toBeHidden()
    await button(page).click()
    await expect(text(page)).toBeVisible()
  })

  test('Enter on the "i" shows it and hides it', async ({ page, isMobile }) => {
    test.skip(isMobile, 'keyboard')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).focus()
    await page.keyboard.press('Enter')
    await expect(text(page)).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(text(page)).toBeHidden()
  })

  test('a tap on the "i" shows it, a tap on the map folds it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await button(page).tap()
    await expect(text(page)).toBeVisible()
    await page.touchscreen.tap(195, 450)
    await expect(text(page)).toBeHidden()
  })

  test('a new source in view does not unfold it', async ({ page }) => {
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await pickView(page, 'Slope')
    await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
    await expect(text(page)).toBeHidden()
  })

  for (const [width, height] of [
    [568, 320],
    [667, 375],
    [844, 340],
  ] as const) {
    for (const view of ['Slope', 'Elevation', 'Avalanche'] as const) {
      test(`open, it covers no control at ${width}x${height} in ${view}`, async ({
        page,
        isMobile,
      }) => {
        test.skip(!isMobile, 'phone layout')
        await page.setViewportSize({ width, height })
        if (view === 'Avalanche') await mockBulletin(page)
        await open(page)
        await expect(text(page)).toBeHidden({ timeout: 60_000 })
        await pickView(page, view)
        if (view === 'Slope') {
          await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
        }
        await button(page).tap()
        await expect(text(page)).toBeVisible()
        if (view === 'Avalanche') await expect(text(page)).toContainText('avalanche.report')
        const credit = await page.locator('.maplibregl-ctrl-attrib').boundingBox()
        if (!credit) throw new Error('the credit is not on screen')
        for (const selector of ['.legend', '.segmented', '.compass', '.chrome--top']) {
          const other = await page.locator(selector).boundingBox()
          if (!other) throw new Error(`${selector} is not on screen`)
          const covered =
            credit.x < other.x + other.width &&
            other.x < credit.x + credit.width &&
            credit.y < other.y + other.height &&
            other.y < credit.y + credit.height
          expect(covered, `over ${selector}: ${JSON.stringify([credit, other])}`).toBe(false)
        }
      })
    }
  }

  const credit = (page: Page) => page.locator('.maplibregl-ctrl-attrib')
  const toggle = (page: Page) => button(page).evaluate((el: HTMLElement) => el.click())
  const settled = (page: Page) =>
    credit(page).evaluate((el) =>
      Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
    )
  const drawFile = {
    name: 'line.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx version="1.1" creator="test"><trk><trkseg>' +
        '<trkpt lat="42.6314" lon="0.6564"/><trkpt lat="42.6354" lon="0.6604"/>' +
        '</trkseg></trk></gpx>',
    ),
  }
  const openLine = async (page: Page) => {
    await page.locator('input[type=file]').setInputFiles(drawFile)
    await expect(page.locator('.track-panel')).toBeVisible()
  }
  const foldFilter = async (page: Page) => {
    await pickView(page, 'Filter')
    await page.getByRole('button', { name: 'Close filter' }).click()
    await expect(page.locator('.filter--folded')).toBeVisible()
  }
  const slope = async (page: Page) => {
    await pickView(page, 'Slope')
    await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
  }

  // Every place the styles give the credit, with the screen that gets it.
  const LAYOUTS: {
    name: string
    phone: boolean
    size?: [number, number]
    set: (page: Page) => Promise<void>
  }[] = [
    { name: 'on a computer', phone: false, set: slope },
    { name: 'on a narrow window', phone: false, size: [900, 700], set: slope },
    { name: 'on a low window', phone: false, size: [1280, 460], set: slope },
    { name: 'on a computer with a line', phone: false, set: openLine },
    { name: 'over the legend', phone: true, set: slope },
    { name: 'held sideways', phone: true, size: [844, 390], set: slope },
    { name: 'with the filter open', phone: true, set: (page) => pickView(page, 'Filter') },
    { name: 'with the filter folded', phone: true, set: foldFilter },
    { name: 'sideways under the folded filter', phone: true, size: [844, 390], set: foldFilter },
    { name: 'with a line', phone: true, set: openLine },
    { name: 'sideways with a line', phone: true, size: [844, 390], set: openLine },
    {
      name: 'over a docked card',
      phone: true,
      size: [390, 700],
      set: async (page) => {
        await page.touchscreen.tap(195, 350)
        await expect(page.locator('.readout__card[data-pinned="true"]')).toBeVisible()
      },
    },
  ]

  for (const layout of LAYOUTS) {
    test(`the "i" does not move when the text opens and folds, ${layout.name}`, async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile !== layout.phone, layout.phone ? 'phone' : 'computer')
      if (layout.size) {
        const [width, height] = layout.size
        await page.setViewportSize({ width, height })
      }
      await open(page)
      await expect(text(page)).toBeHidden({ timeout: 60_000 })
      await layout.set(page)
      await expect(text(page)).toBeHidden()
      const folded = await button(page).boundingBox()
      await toggle(page)
      await settled(page)
      await expect(text(page)).toBeVisible()
      // More than one line of text.
      expect((await text(page).boundingBox())?.height).toBeGreaterThan(25)
      expect(await button(page).boundingBox()).toEqual(folded)
      await page.screenshot({ path: test.info().outputPath('open.png') })
      await toggle(page)
      // Half way through the fade too.
      expect(await button(page).boundingBox()).toEqual(folded)
      await settled(page)
      await expect(text(page)).toBeHidden()
      expect(await button(page).boundingBox()).toEqual(folded)
      await page.screenshot({ path: test.info().outputPath('folded.png') })
    })
  }

  test('the text fades, turns back half way, and takes no press while it goes', async ({
    page,
  }) => {
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    const found = await button(page).evaluate((el: HTMLElement) => {
      const inner = el.parentElement?.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-inner')
      if (!inner) throw new Error('the credit has no text')
      const opacity = () => Number(getComputedStyle(inner).opacity)
      el.click()
      const start = opacity()
      const fade = inner
        .getAnimations()
        .find((a) => (a as CSSTransition).transitionProperty === 'opacity')
      if (!fade) return null
      fade.pause()
      fade.currentTime = 90
      const half = opacity()
      el.click()
      const back = opacity()
      // Still drawn on its way out, and the press goes through it.
      for (const a of inner.getAnimations()) a.pause()
      const box = inner.getBoundingClientRect()
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return {
        duration: fade.effect?.getTiming().duration,
        start,
        half,
        back,
        drawn: box.height > 0,
        taken: inner.parentElement?.contains(hit),
      }
    })
    if (!found) throw new Error('the text does not fade')
    expect(found.duration).toBe(180)
    expect(found.start).toBe(0)
    expect(found.half).toBeGreaterThan(0)
    expect(found.half).toBeLessThan(1)
    expect(found.back).toBeCloseTo(found.half, 2)
    expect(found.drawn).toBe(true)
    expect(found.taken).toBe(false)
  })

  test('with reduced motion it opens and folds at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    const found = await button(page).evaluate((el: HTMLElement) => {
      const box = el.parentElement as HTMLElement
      const inner = box.querySelector('.maplibregl-ctrl-attrib-inner') as HTMLElement
      const now = () => ({
        opacity: getComputedStyle(inner).opacity,
        display: getComputedStyle(inner).display,
        moving: box.getAnimations({ subtree: true }).length,
      })
      el.click()
      const opened = now()
      el.click()
      return { opened, folded: now() }
    })
    expect(found.opened).toEqual({ opacity: '1', display: 'block', moving: 0 })
    expect(found.folded).toEqual({ opacity: '0', display: 'none', moving: 0 })
  })

  test('folded, its links are out of the tab order and of the screen reader', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'keyboard')
    await open(page)
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
    await expect(credit(page).getByRole('link')).toHaveCount(0)
    await button(page).focus()
    await page.keyboard.press('Tab')
    expect(await credit(page).evaluate((el) => el.contains(document.activeElement))).toBe(false)
  })
})
