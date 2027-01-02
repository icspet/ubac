import { fileURLToPath } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { noisyCanvas } from './canvas-noise'
import { FORBIDDEN } from './forbidden'
import { pickView } from './map-views'
import { mockMapterhorn } from './mapterhorn-mock'
import { FAR_AWAY, IN_SHADE, IN_SUN, mockSunDem, SUN_VIEW, sunPlace } from './sun-dem'
import {
  atDesk,
  deskBar,
  expect,
  inSheet,
  keepPicture,
  LEGEND,
  type Page,
  raise,
  sizeTag,
  test,
  topRow,
} from './test'
import { withoutIce } from './without-ice'

test.use({ map: 'light' })

// Spec 016: which ground is in the sun at an hour, over an invented relief (`sun-dem.ts`).

const screenshotCss = fileURLToPath(new URL('./screenshot.css', import.meta.url))
const NOTE = 'Sun and shade from the terrain, an estimate. Clouds and trees are not counted.'
const MIDDAY = String(12 * 60 + 50)

const legend = (page: Page) => page.getByRole('region', { name: 'Sun legend' })
const said = (page: Page) => legend(page).locator('.legend__status')
const clock = (page: Page) => legend(page).locator('.sun-when .legend__figure')
const day = (page: Page) => legend(page).getByRole('button', { name: /^Day: / })
const hour = (page: Page) => page.getByRole('slider', { name: 'Hour' })
const card = (page: Page) => page.getByRole('region', { name: 'Point readout' })

/** The picture on the map is of the day and hour shown. */
async function computed(page: Page) {
  await expect(legend(page).locator('.legend__loading')).toHaveText('')
  await page.waitForFunction(() => window.__ubacMap?.getSource('ubac-sun-near') !== undefined)
}

async function open(page: Page, hash = SUN_VIEW) {
  // 09:34 in the Alps and the Pyrenees, whatever the clock of the machine says.
  await page.clock.setFixedTime(new Date('2026-12-21T08:34:00Z'))
  await page.goto(`/${hash}`)
  await page.locator('[data-map-ready]').waitFor()
  await pickView(page, 'Sun')
}

const press = async (page: Page, place: [number, number]) => {
  const { x, y } = await page.evaluate((at) => {
    const map = window.__ubacMap as NonNullable<Window['__ubacMap']>
    const box = map.getCanvas().getBoundingClientRect()
    const point = map.project(at)
    return { x: point.x + box.x, y: point.y + box.y }
  }, place)
  await page.mouse.click(x, y)
}

/** What the card of a point says of the light there. */
async function expectLight(page: Page, place: [number, number], light: string) {
  const center = await page.evaluate(() => window.__ubacMap?.getCenter())
  await press(page, place)
  await expect(card(page).locator('.readout__figures')).toContainText(`Light${light}`)
  await card(page).getByRole('button', { name: 'Close point readout' }).click()
  // Gone from the screen, or the next press can land on it.
  await expect(card(page)).toHaveCount(0)
  // On a phone the map may have moved down to make room for the card.
  await page.evaluate((to) => to && window.__ubacMap?.jumpTo({ center: to }), center)
}

/** Red, green and blue as the map is painted at a place. */
async function painted(page: Page, place: [number, number]) {
  return page.evaluate(async (at) => {
    const map = window.__ubacMap as NonNullable<Window['__ubacMap']>
    const point = map.project(at)
    const drawn = new Promise<number[]>((resolve) => {
      map.once('render', () => {
        const canvas = map.getCanvas()
        const gl = canvas.getContext('webgl2') as WebGL2RenderingContext
        const scale = canvas.width / canvas.clientWidth
        const pixel = new Uint8Array(4)
        const [x, y] = [point.x * scale, canvas.height - point.y * scale]
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        resolve([...pixel.subarray(0, 3)])
      })
    })
    map.triggerRepaint()
    return drawn
  }, place)
}

const blueness = async (page: Page, place: [number, number]) => {
  const [red = 0, , blue = 0] = await painted(page, place)
  return blue - red
}

test.beforeEach(async ({ page }) => {
  await mockMapterhorn(page)
})

test.describe('sun view', () => {
  test('opens on now, in the time of the place', async ({ page }) => {
    await mockSunDem(page)
    await open(page)
    await expect(day(page)).toHaveText('Mon 21 Dec 2026')
    await expect(clock(page)).toHaveText('09:30')
    await expect(hour(page)).toHaveAttribute('aria-valuetext', '09:30')
    // By keyboard, ten minutes at a time.
    await hour(page).focus()
    await page.keyboard.press('ArrowRight')
    await expect(clock(page)).toHaveText('09:40')
  })

  test('paints the shadow of a wall, and says it at a point', async ({ page }) => {
    await mockSunDem(page)
    await open(page)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await expect.poll(() => blueness(page, IN_SHADE)).toBeGreaterThan(40)
    const inSun = await painted(page, IN_SUN)
    expect(Math.max(...inSun)).toBeLessThan(60)
    expect(await blueness(page, IN_SUN)).toBeLessThan(20)
    await expectLight(page, IN_SHADE, 'Shade')
    await expectLight(page, IN_SUN, 'Sun')
    // In no other view.
    await pickView(page, 'Relief')
    await press(page, IN_SUN)
    await expect(card(page).locator('.readout__figures')).not.toContainText('Light')
    expect(await page.evaluate(() => window.__ubacMap?.getSource('ubac-sun-near'))).toBeUndefined()
  })

  // It opened over the legend, up to under the view picker of a low window.
  test('its calendar is all in sight, under nothing', async ({ page, isMobile }) => {
    const sizes = isMobile
      ? [
          [390, 844],
          [360, 640],
        ]
      : [
          [1440, 900],
          [1280, 640],
          [1024, 520],
        ]
    await mockSunDem(page)
    await open(page)
    for (const [width, height] of sizes as [number, number][]) {
      await page.setViewportSize({ width, height })
      await day(page).click()
      const calendar = legend(page).getByRole('dialog', { name: 'Choose a day' })
      await expect(calendar.getByText('December 2026')).toBeVisible()
      await expect
        .poll(
          () =>
            calendar.evaluate((el) =>
              [...el.querySelectorAll('button:not(:disabled), p, th')]
                .filter((part) => {
                  const box = part.getBoundingClientRect()
                  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
                  return !part.contains(document.elementFromPoint(x, y))
                })
                .map((part) => part.textContent),
            ),
          { message: `at ${width}x${height}` },
        )
        .toEqual([])
      await page.keyboard.press('Escape')
      await expect(calendar).toBeHidden()
    }
  })

  test('a double click on its words, or on a zone, selects nothing', async ({ page }) => {
    await mockSunDem(page)
    await open(page)
    const selected = () => page.evaluate(() => getSelection()?.toString())
    await day(page).click()
    await legend(page).getByText('December 2026').dblclick()
    expect(await selected()).toBe('')
    await page.keyboard.press('Escape')
    await legend(page).getByText('Shade', { exact: true }).dblclick()
    expect(await selected()).toBe('')
    if (inSheet(page)) {
      await page.locator('.sheet-tabs label').first().dblclick()
      expect(await selected()).toBe('')
    }
  })

  test('its calendar picks a day, with a pointer and with the keyboard', async ({ page }) => {
    await mockSunDem(page)
    await open(page)
    const calendar = legend(page).getByRole('dialog', { name: 'Choose a day' })
    await expect(calendar).toBeHidden()
    await day(page).click()
    await expect(calendar.getByText('December 2026')).toBeVisible()
    // On the day of the map, which is today here.
    const chosen = calendar.getByRole('button', { name: 'Monday 21 December 2026' })
    await expect(chosen).toBeFocused()
    await expect(chosen).toHaveAttribute('aria-pressed', 'true')
    await expect(chosen).toHaveAttribute('aria-current', 'date')
    await calendar.getByRole('button', { name: 'Next month' }).click()
    await calendar.getByRole('button', { name: 'Friday 15 January 2027' }).click()
    await expect(calendar).toBeHidden()
    await expect(day(page)).toHaveText('Fri 15 Jan 2027')
    await hour(page).fill(MIDDAY)
    await computed(page)
    await expectLight(page, IN_SUN, 'Sun')

    // Enter opens it, the arrows go by days and weeks, the page keys by months.
    await day(page).focus()
    await page.keyboard.press('Enter')
    for (const key of ['ArrowRight', 'ArrowDown', 'PageDown']) await page.keyboard.press(key)
    await expect(calendar.getByRole('button', { name: 'Tuesday 23 February 2027' })).toBeFocused()
    // Escape leaves the day as it was, and gives the focus back.
    await page.keyboard.press('Escape')
    await expect(calendar).toBeHidden()
    await expect(day(page)).toBeFocused()
    await expect(day(page)).toHaveText('Fri 15 Jan 2027')
    await day(page).click()
    await calendar.getByRole('button', { name: 'Today' }).click()
    await expect(day(page)).toHaveText('Mon 21 Dec 2026')
  })

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
    [844, 390],
    [568, 320],
  ] as const) {
    test(`its calendar is whole on the screen at ${width}x${height}`, {
      tag: sizeTag(width < 900),
    }, async ({ page }) => {
      await page.setViewportSize({ width, height })
      await mockSunDem(page)
      await open(page)
      await day(page).click()
      const calendar = legend(page).getByRole('dialog', { name: 'Choose a day' })
      await expect(calendar).toBeInViewport({ ratio: 1 })
      // Its first and last buttons have nothing over them.
      for (const name of ['Next month', 'Tuesday 1 December 2026', 'Thursday 31 December 2026']) {
        await calendar.getByRole('button', { name }).click({ trial: true })
      }
    })
  }

  test('says nothing of the hour before when the shade cannot be computed', async ({ page }) => {
    await mockSunDem(page)
    await page.addInitScript(() => {
      // A worker that fails when it is told to.
      const post = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (message: { sun?: unknown }, ...rest: unknown[]) {
        if ((window as { sunFails?: boolean }).sunFails && message?.sun) {
          this.dispatchEvent(new ErrorEvent('error', { message: 'test' }))
          return
        }
        ;(post as (...args: unknown[]) => void).call(this, message, ...rest)
      }
    })
    await open(page)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await press(page, IN_SUN)
    await expect(card(page).locator('.readout__figures')).toContainText('LightSun')
    await page.evaluate(() => {
      ;(window as { sunFails?: boolean }).sunFails = true
    })
    await hour(page).fill('600')
    await expect(said(page)).toHaveText('Cannot compute sun and shade.')
    await expect(card(page).locator('.readout__figures')).toContainText('LightUnknown')
    expect(await page.evaluate(() => window.__ubacMap?.getSource('ubac-sun-near'))).toBeUndefined()
  })

  test('paints the new hour on the 3D relief, far away too @real-map', async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, 'the same code on a small screen')
    await mockSunDem(page)
    await open(page, `${SUN_VIEW}/0/60`)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await page.waitForFunction(() => window.__ubacMap?.loaded())
    await expect.poll(() => blueness(page, FAR_AWAY)).toBeLessThan(20)
    await hour(page).fill('0')
    await computed(page)
    await expect.poll(() => blueness(page, FAR_AWAY)).toBeGreaterThan(40)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await expect.poll(() => blueness(page, FAR_AWAY)).toBeLessThan(20)
  })

  // An iPhone drew thin lines of sun and shade over the whole map (2026-12-26).
  test('is as exact in a browser that adds noise to what a canvas holds', async ({ page }) => {
    await noisyCanvas(page)
    // The dashes of the ice hatch are blue too.
    await withoutIce(page)
    await mockSunDem(page)
    await open(page)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await expect.poll(() => blueness(page, IN_SHADE)).toBeGreaterThan(40)
    // Flat ground in the sun, row after row: with noise some come out blue.
    for (let row = 240; row < 400; row += 5) {
      expect(await blueness(page, sunPlace(row)), `row ${row}`).toBeLessThan(20)
    }
    await expectLight(page, IN_SUN, 'Sun')
  })

  test('says that it cannot compute where no way of reading is exact', async ({ page }) => {
    await noisyCanvas(page, { noFrames: true })
    await mockSunDem(page)
    await open(page)
    await hour(page).fill(MIDDAY)
    await expect(said(page)).toHaveText('Cannot compute sun and shade.')
    // No figure is better than a wrong one. This place is clear of the legend on a phone too.
    await press(page, IN_SHADE)
    await expect(card(page)).toContainText('The terrain here could not be read')
    await expect(card(page).locator('.readout__figures')).toHaveCount(0)
  })

  test('says that the sun is down, and all is shade', async ({ page }) => {
    await mockSunDem(page)
    await open(page)
    await hour(page).fill('0')
    await expect(said(page)).toHaveText('The sun is down.')
    await computed(page)
    await expectLight(page, IN_SUN, 'Shade')
  })

  test('ground with no data never reads as sun', async ({ page }) => {
    await mockSunDem(page, { hole: true })
    await open(page)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await expect(said(page)).toContainText('no terrain data')
    await expect(legend(page).getByRole('button', { name: 'Try again' })).toBeVisible()
    // Grey: lighter than any ground in the sun of this relief, and far from the blue of the shade.
    const [red = 0, , blue = 0] = await painted(page, IN_SHADE)
    expect(red).toBeGreaterThan(70)
    expect(blue - red).toBeLessThan(20)
    await press(page, IN_SHADE)
    await expect(card(page)).toBeVisible()
    await expect(card(page)).not.toContainText('LightSun')
  })

  test('asks again by itself for ground that failed', async ({ page }) => {
    let down = true
    await mockSunDem(page, { down: () => down })
    await open(page)
    await hour(page).fill(MIDDAY)
    await expect(said(page)).toContainText('no terrain data')
    down = false
    // Nobody presses anything.
    await expect(said(page)).not.toContainText('no terrain data')
    await computed(page)
    await expectLight(page, IN_SHADE, 'Shade')
  })

  test('says to zoom in from far away', async ({ page }) => {
    await mockSunDem(page)
    await open(page, '#8/42.6/0.65')
    await expect(said(page)).toHaveText('Zoom in to see sun and shade')
  })

  test('says what it counts, with no forbidden word and nothing for axe', async ({ page }) => {
    await mockSunDem(page)
    await open(page)
    await computed(page)
    await expect(legend(page).getByText(NOTE)).toBeInViewport({ ratio: 1 })
    if (atDesk(page)) await raise(page)
    const text = await legend(page).innerText()
    expect(text).toContain('Central European time')
    // The source of the relief is in the credit of the map.
    await expect(page.locator('.maplibregl-ctrl-attrib-inner')).toContainText('Mapterhorn')
    expect(text).not.toMatch(FORBIDDEN)
    for (const control of [hour(page), day(page)]) {
      expect((await control.boundingBox())?.height).toBeGreaterThan(47.99)
    }
    const { violations } = await new AxeBuilder({ page })
      .include(':is(.legend, .view-sheet)')
      .analyze()
    expect(violations).toEqual([])
  })

  test('the word that it computes moves neither the day nor the hour', async ({ page }) => {
    await open(page)
    const places = () =>
      Promise.all(
        ['.day-picker__button', '.sun-when .legend__figure', '.sun-hour'].map((part) =>
          legend(page).locator(part).boundingBox(),
        ),
      )
    const words = legend(page).locator('.legend__loading')
    await expect(words).toBeEmpty()
    const before = await places()
    // Said by hand: how long it computes for depends on the machine.
    await words.evaluate((element) => element.append('Computing'))
    await expect(words).toBeVisible()
    expect(await places()).toEqual(before)
  })

  test('the mouse has the cursor of a control all over the slider', async ({ page, isMobile }) => {
    test.skip(isMobile, 'a finger has no cursor')
    await open(page)
    const cursors = await legend(page)
      .locator('.sun-hour')
      .evaluate((slider) => {
        const { x, y, width, height } = slider.getBoundingClientRect()
        return [0.1, 0.5, 0.9].flatMap((across) =>
          [0.1, 0.5, 0.95].map((down) => {
            const on = document.elementFromPoint(x + width * across, y + height * down)
            return on && getComputedStyle(on).cursor
          }),
        )
      })
    expect(new Set(cursors)).toEqual(new Set(['pointer']))
  })

  // With terrain missing and the button to try again, the tallest it gets.
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [750, 342],
    [568, 320],
  ] as const) {
    test(`no control covers another at ${width}x${height}`, async ({ page, isMobile }) => {
      test.skip(!isMobile, 'phone layout')
      await page.setViewportSize({ width, height })
      await mockSunDem(page, { hole: true })
      await open(page)
      await expect(legend(page).getByRole('button', { name: 'Try again' })).toBeVisible()
      // The tallest it gets: ground missing and ice in view.
      await expect(legend(page).getByText(/^Glacier:/)).toBeVisible()
      await legend(page).evaluate((box) => Promise.all(box.getAnimations().map((a) => a.finished)))
      await keepPicture(page, `sun-${width}x${height}`)
      const controls = [
        ...topRow(page),
        '.compass',
        '.map-tools',
        ...deskBar(page),
        '.maplibregl-ctrl-attrib',
        LEGEND,
      ]
      const boxes = await Promise.all(
        controls.map(async (selector) => {
          const found = await page.locator(selector).boundingBox()
          if (!found) throw new Error(`${selector} is not on screen`)
          return { selector, ...found }
        }),
      )
      // Of the sheet of a phone, what is on screen at its low height.
      await expect(page.locator(':is(.legend, .view-sheet__peek)')).toBeInViewport({ ratio: 1 })
      // Nothing spills out of its box.
      const inner = await legend(page).evaluate((box) => {
        const { right } = box.getBoundingClientRect()
        return [...box.querySelectorAll('input, button, .legend__figure')]
          .filter((e) => e.checkVisibility())
          .map((e) => right - e.getBoundingClientRect().right)
      })
      expect(Math.min(...inner)).toBeGreaterThan(5)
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

  test('legend matches the visual baseline', async ({ page, isMobile }) => {
    if (isMobile) await page.setViewportSize({ width: 390, height: 844 })
    await mockSunDem(page)
    await open(page)
    await hour(page).fill(MIDDAY)
    await computed(page)
    await page.waitForFunction(() => window.__ubacMap?.loaded())
    await expect(page).toHaveScreenshot('sun-legend.png', { stylePath: screenshotCss })
  })
})
