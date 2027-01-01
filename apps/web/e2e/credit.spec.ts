import { mockBulletin } from './bulletin-mock'
import { pickView } from './map-views'
import { mockDem, mockMapterhorn } from './mapterhorn-mock'
import { expect, keepPicture, LEGEND, type Page, sizeTag, switcher, test } from './test'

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

/** Once it has been seen and has folded: before its text arrives it is hidden too, and then opens. */
async function folded(page: Page) {
  await expect(text(page)).toBeVisible()
  await expect(text(page)).toBeHidden({ timeout: 60_000 })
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
    await folded(page)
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
    await folded(page)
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
    await folded(page)
    await button(page).focus()
    await page.keyboard.press('Enter')
    await expect(text(page)).toBeVisible()
    await page.keyboard.press('Enter')
    await expect(text(page)).toBeHidden()
  })

  test('a tap on the "i" shows it, a tap on the map folds it', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'touch')
    await open(page)
    await folded(page)
    await button(page).tap()
    await expect(text(page)).toBeVisible()
    await page.touchscreen.tap(195, 450)
    await expect(text(page)).toBeHidden()
  })

  test('folds by itself on a phone whose last tap was where it opens', async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'touch')
    await open(page)
    await expect(text(page)).toBeVisible()
    // What Safari leaves after a tap: `:hover`, with no pointer there.
    await text(page).hover()
    await expect(text(page)).toBeHidden({ timeout: 60_000 })
  })

  test('a new source in view does not unfold it', async ({ page }) => {
    await open(page)
    await folded(page)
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
        await folded(page)
        await pickView(page, view)
        if (view === 'Slope') {
          await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
        }
        await button(page).tap()
        await expect(text(page)).toBeVisible()
        if (view === 'Avalanche') await expect(text(page)).toContainText('avalanche.report')
        const credit = await page.locator('.maplibregl-ctrl-attrib').boundingBox()
        if (!credit) throw new Error('the credit is not on screen')
        for (const selector of [LEGEND, ...switcher(width), '.compass', '.chrome--top']) {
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
  /**
   * Where the "i" is before a press and through its change, read in one task: nothing else that
   * loads on the screen can move it in between.
   */
  const pressAndMeasure = async (page: Page) =>
    button(page).evaluate(
      (el: HTMLElement, half) => {
        const at = () => {
          const { x, y, width, height } = el.getBoundingClientRect()
          return { x, y, width, height }
        }
        const moving = () => el.parentElement?.getAnimations({ subtree: true }) ?? []
        const before = at()
        el.click()
        const after = [at()]
        for (const a of moving()) a.currentTime = half
        after.push(at())
        for (const a of moving()) a.finish()
        after.push(at())
        return { before, after }
      },
      (await fadeTime(page)) / 2,
    )
  // Not by `finished`: Chromium can leave that promise pending for the transition that ends in
  // `display: none`.
  const settled = (page: Page) =>
    expect
      .poll(() =>
        credit(page).evaluate(
          (el) =>
            el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length,
        ),
      )
      .toBe(0)
  // Folded by itself, with its text in: before the text arrives it counts as hidden too.
  const openFolded = async (page: Page) => {
    await open(page)
    await expect(text(page)).toContainText('©')
    await folded(page)
  }
  /** `--ubac-time-state` in milliseconds, as the page has it. */
  const fadeTime = (page: Page) =>
    page.evaluate(() => {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--ubac-time-state')
      return Number.parseFloat(value) * (value.trim().endsWith('ms') ? 1 : 1000)
    })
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
    { name: 'on a computer with a line', phone: false, size: [800, 700], set: openLine },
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
    test(`the "i" does not move when the text opens and folds, ${layout.name}`, {
      tag: sizeTag(layout.phone),
    }, async ({ page }) => {
      if (layout.size) {
        const [width, height] = layout.size
        await page.setViewportSize({ width, height })
      }
      await openFolded(page)
      await layout.set(page)
      await expect(text(page)).toBeHidden()
      // Several lines in every place, whatever the sources in view say.
      await text(page).evaluate((el) =>
        el.append(' | © A second source with a long name, under the same licence'.repeat(2)),
      )
      const opened = await pressAndMeasure(page)
      await expect(text(page)).toBeVisible()
      // More than one line of text.
      expect((await text(page).boundingBox())?.height).toBeGreaterThan(25)
      await keepPicture(page, 'open')
      const folded = await pressAndMeasure(page)
      await expect(text(page)).toBeHidden()
      // The scale, put away while the text is open, is back.
      await expect(page.locator('.map-scale')).toHaveCSS('opacity', '1')
      for (const press of [opened, folded]) {
        // At once, half way through the fade and at its end.
        expect(press.after).toEqual([press.before, press.before, press.before])
      }
      await keepPicture(page, 'folded')
    })
  }

  // Safari and Firefox fold it at once (MapView.css).
  test('the text fades, turns back half way, and takes no press while it goes', {
    tag: '@chromium',
  }, async ({ page }) => {
    await openFolded(page)
    await settled(page)
    const found = await button(page).evaluate(
      async (el: HTMLElement, halfTime) => {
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
        fade.currentTime = halfTime
        // Until the <details> has opened, by the clock of the animations: turned back when it has
        // barely begun, it closes at once, and `getAnimations` does not list it to hold it too.
        const clock = () => Number(document.timeline.currentTime)
        const opened = clock() + 3 * halfTime
        while (clock() < opened) await new Promise((drawn) => requestAnimationFrame(drawn))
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
          // Painted, not only laid out: a closed <details> can skip its content.
          drawn: inner.checkVisibility() && box.height > 0,
          taken: inner.parentElement?.contains(hit),
        }
      },
      (await fadeTime(page)) / 2,
    )
    if (!found) throw new Error('the text does not fade')
    expect(found.duration).toBe(await fadeTime(page))
    expect(found.start).toBe(0)
    expect(found.half).toBeGreaterThan(0)
    expect(found.half).toBeLessThan(1)
    expect(found.back).toBeCloseTo(found.half, 2)
    expect(found.drawn).toBe(true)
    expect(found.taken).toBe(false)
  })

  test('a source that changes while it is open does not fade it in again', async ({ page }) => {
    await openFolded(page)
    await button(page).evaluate((el: HTMLElement) => el.click())
    await settled(page)
    // The control is made anew for a new source: note how its text is drawn as it arrives.
    await page.evaluate(() => {
      const seen: string[] = []
      Object.assign(window, { __creditOpacity: seen })
      const corner = document.querySelector('.maplibregl-ctrl-bottom-right') as HTMLElement
      new MutationObserver(() => {
        const inner = corner.querySelector('.maplibregl-ctrl-attrib-inner')
        if (inner) seen.push(getComputedStyle(inner).opacity)
      }).observe(corner, { childList: true })
    })
    await pickView(page, 'Slope')
    await expect(text(page)).toContainText('CC BY 4.0', { timeout: 30_000 })
    const seen = await page.evaluate(
      () => (window as unknown as { __creditOpacity: string[] }).__creditOpacity,
    )
    expect(seen.length).toBeGreaterThan(0)
    expect(new Set(seen)).toEqual(new Set(['1']))
  })

  test('a browser that cannot keep the text for a fade out folds the box at once', async ({
    page,
  }) => {
    await openFolded(page)
    // As Safari and Firefox see the styles: without what `@supports (overlay: auto)` holds.
    const removed = await page.evaluate(() => {
      let count = 0
      const strip = (list: CSSStyleSheet | CSSGroupingRule) => {
        for (let i = list.cssRules.length - 1; i >= 0; i--) {
          const rule = list.cssRules[i]
          if (rule instanceof CSSSupportsRule && rule.conditionText.includes('overlay')) {
            list.deleteRule(i)
            count++
          } else if (rule instanceof CSSGroupingRule) strip(rule)
        }
      }
      for (const sheet of document.styleSheets) strip(sheet)
      return count
    })
    expect(removed).toBeGreaterThan(0)
    await button(page).evaluate((el: HTMLElement) => el.click())
    await settled(page)
    const found = await button(page).evaluate((el: HTMLElement) => {
      const box = el.parentElement as HTMLElement
      el.click()
      const inner = box.querySelector('.maplibregl-ctrl-attrib-inner') as HTMLElement
      return {
        width: box.getBoundingClientRect().width,
        button: el.getBoundingClientRect().width,
        display: getComputedStyle(inner).display,
        moving: box.getAnimations().length,
      }
    })
    expect(found).toEqual({ width: found.button, button: 24, display: 'none', moving: 0 })
  })

  test('over a docked card, it stays on top until the text has gone', { tag: '@chromium' }, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, 'phone')
    await page.setViewportSize({ width: 390, height: 700 })
    await openFolded(page)
    await page.touchscreen.tap(195, 350)
    await expect(page.locator('.readout__card[data-pinned="true"]')).toBeVisible()
    await expect(text(page)).toBeHidden()
    await settled(page)
    await button(page).evaluate((el: HTMLElement) => el.click())
    await expect(credit(page)).toHaveClass(/maplibregl-compact-show/)
    await settled(page)
    const layer = () =>
      page.locator('.maplibregl-ctrl-bottom-right').evaluate((el) => getComputedStyle(el).zIndex)
    const open = await layer()
    expect(open).not.toBe('auto')
    const folding = await button(page).evaluate((el: HTMLElement) => {
      el.click()
      return getComputedStyle(el.closest('.maplibregl-ctrl-bottom-right') as Element).zIndex
    })
    expect(folding).toBe(open)
    await expect.poll(layer).toBe('auto')
  })

  test('with reduced motion it opens and folds at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openFolded(page)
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
    await openFolded(page)
    await expect(credit(page).getByRole('link')).toHaveCount(0)
    await button(page).focus()
    await page.keyboard.press('Tab')
    expect(await credit(page).evaluate((el) => el.contains(document.activeElement))).toBe(false)
  })
})
