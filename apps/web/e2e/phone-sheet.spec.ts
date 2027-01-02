/** The sheet at the foot of a phone, with the legend and the texts of every view (spec 022). */

import { mockBulletin, tapRegion } from './bulletin-mock'
import { pickView, VIEWS, viewList, viewPicker } from './map-views'
import { ON_ICE } from './mapterhorn-mock'
import {
  closeFilter,
  expect,
  frameDrawn,
  LINE,
  openGpx,
  type Page,
  raise,
  SHEET,
  settled,
  showCharts,
  showTab,
  test,
} from './test'

test.use({ map: 'light' })

const PHONES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
]
const ON_ICE_VIEW = `/#12/${ON_ICE[1]}/${ON_ICE[0]}/0/0`

const sheet = (page: Page) => page.locator(SHEET)
const handle = (page: Page) =>
  sheet(page).getByRole('button', { name: 'Change the height of the panel' })

async function open(page: Page, size = { width: 390, height: 844 }, path = '/') {
  await page.setViewportSize(size)
  await page.goto(path)
  await page.locator('[data-map-ready]').waitFor()
  await expect(sheet(page)).toBeVisible()
}

/** How much of the screen is under the top of the sheet, once it has stopped. */
const covered = (page: Page) =>
  sheet(page).evaluate(async (element) => {
    let last = Number.NaN
    let top = element.getBoundingClientRect().top
    for (let still = 0; still < 3; ) {
      await new Promise(requestAnimationFrame)
      last = top
      top = element.getBoundingClientRect().top
      still = Math.abs(top - last) < 0.1 ? still + 1 : 0
    }
    return window.innerHeight - top
  })

async function drag(page: Page, by: number, steps: number) {
  const box = await handle(page).boundingBox()
  if (!box) throw new Error('no handle')
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(x, y + (by * i) / steps)
    await frameDrawn(page)
  }
}

/** A finger down the middle of the screen, as the browser gets it: it can take it for a scroll. `@chromium-phone`. */
async function finger(page: Page, from: number, to: number) {
  const session = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    session.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: 160, y }],
    })
  await touch('touchStart', from)
  const steps = 30
  for (let i = 1; i <= steps; i++) await touch('touchMove', from + ((to - from) * i) / steps)
  await touch('touchEnd')
  await session.detach()
}

/**
 * Those of the elements that cannot be read where they are: not there, out of the window, or with
 * something else over their middle. A box with no height, an empty list, has nothing to read.
 */
const hidden = (page: Page, selector: string) =>
  page.evaluate((query) => {
    const elements = [...document.querySelectorAll(query)].filter((e) => e.clientHeight > 0)
    if (elements.length === 0) return [`no ${query}`]
    return elements.flatMap((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect()
      const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
      // What the handle takes a press for reaches over the words under it, and hides nothing.
      const clear = element.contains(hit) || hit?.classList.contains('view-sheet__grab')
      const read = bottom <= window.innerHeight && top >= 0 && clear
      return read ? [] : [`${element.textContent} under ${hit?.className} at ${top}-${bottom}`]
    })
  }, selector)

test.describe('the phone sheet', { tag: '@phone-size' }, () => {
  test('has every view at a low height that leaves the map', async ({ page }) => {
    await open(page)
    for (const view of VIEWS) {
      await pickView(page, view)
      // The filter opens raised, to be set.
      if (view === 'Filter') await closeFilter(page)
      await expect(sheet(page)).toHaveAttribute('data-at', 'low')
      await expect(handle(page)).toHaveAttribute('aria-expanded', 'false')
      // SC-001.
      expect(await covered(page), view).toBeLessThanOrEqual(844 * 0.3)
    }
    await expect(page.getByRole('radio', { name: 'Europe' })).toHaveCount(0)
  })

  test('goes through three heights with its button and the arrow keys', async ({ page }) => {
    await open(page)
    const low = await covered(page)
    await handle(page).click()
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await expect(handle(page)).toHaveAttribute('aria-expanded', 'true')
    const middle = await covered(page)
    expect(middle).toBeGreaterThan(low + 100)
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    expect(await covered(page)).toBeGreaterThan(middle + 100)
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    await handle(page).press('ArrowDown')
    await handle(page).press('ArrowDown')
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    expect(await covered(page)).toBeCloseTo(low, 0)
  })

  test('follows the finger, stops at the nearest height and never leaves', async ({ page }) => {
    await open(page)
    const low = await covered(page)
    await drag(page, -200, 8)
    // It moves with the finger before it is let go.
    expect((await covered(page)) - low).toBeGreaterThan(150)
    await page.waitForTimeout(150)
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')

    await handle(page).press('ArrowDown')
    await covered(page)
    await drag(page, 120, 6)
    const pulled = await covered(page)
    // It gives way a little.
    expect(low - pulled).toBeGreaterThan(5)
    expect(low - pulled).toBeLessThan(60)
    await page.mouse.up()
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    expect(await covered(page)).toBeCloseTo(low, 0)
  })

  test('takes a flick further than the finger went', async ({ page }) => {
    await open(page)
    await covered(page)
    const box = await handle(page).boundingBox()
    if (!box) throw new Error('no handle')
    // Within one task of the page, so that a slow runner cannot turn a flick into a slow drag.
    await handle(page).evaluate((button, at) => {
      const fire = (type: string, target: EventTarget, y: number) =>
        target.dispatchEvent(
          new MouseEvent(type, { bubbles: true, button: 0, clientX: at.x, clientY: y }),
        )
      fire('mousedown', button, at.y)
      for (const by of [10, 40, 80]) {
        const until = performance.now() + 8
        while (performance.now() < until);
        fire('mousemove', window, at.y - by)
      }
      fire('mouseup', window, at.y - 80)
    }, box)
    await expect(sheet(page)).not.toHaveAttribute('data-at', 'low')
  })

  test('goes with a finger, which scrolls the words only at the full height', {
    tag: '@chromium-phone',
  }, async ({ page }) => {
    await open(page, { width: 320, height: 568 })
    await pickView(page, 'Slope')
    await covered(page)
    const body = sheet(page).locator('.view-sheet__body')
    await finger(page, 500, 250)
    await expect(sheet(page)).not.toHaveAttribute('data-at', 'low')
    await handle(page).press('ArrowUp')
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    await covered(page)
    // Made longer, so that there is something to scroll whatever the view says.
    await body.evaluate((element) => {
      const more = document.createElement('div')
      more.style.height = '900px'
      element.append(more)
    })
    await finger(page, 500, 300)
    await expect.poll(() => body.evaluate((element) => element.scrollTop)).toBeGreaterThan(100)
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    // Once the scroll has run out: it would go on over what is set here.
    await settled(body.locator(':scope > *').first())
    await body.evaluate((element) => {
      element.scrollTop = 0
    })
    await finger(page, 300, 540)
    await expect(sheet(page)).not.toHaveAttribute('data-at', 'full')
  })

  test('a focus under the foot of the screen does not push the map up', async ({ page }) => {
    await open(page)
    await pickView(page, 'Sun')
    await covered(page)
    const scrolled = () =>
      page.evaluate(() => [
        document.querySelector('.app')?.scrollTop,
        document.scrollingElement?.scrollTop,
      ])
    await sheet(page).locator('[aria-haspopup="dialog"]').click()
    await expect(sheet(page).getByRole('dialog')).toBeInViewport({ ratio: 1 })
    expect(await scrolled()).toEqual([0, 0])
    await page.keyboard.press('Escape')
    await pickView(page, 'Slope')
    await handle(page).press('ArrowDown')
    await handle(page).press('ArrowDown')
    await sheet(page).getByRole('link', { name: 'Avalanche bulletins' }).focus()
    expect(await scrolled()).toEqual([0, 0])
  })

  test('the card of a point covers neither the point nor goes under the sheet', async ({
    page,
  }) => {
    await open(page)
    await covered(page)
    // Where it fits neither over the point nor under it.
    await page.mouse.click(200, 320)
    const card = page.locator('.readout__card[data-pinned="true"]')
    await expect(card).toBeVisible()
    await expect(async () => {
      const [c, mark, top] = [
        await card.boundingBox(),
        await page.locator('.readout__mark').boundingBox(),
        await sheet(page).evaluate((e) => e.getBoundingClientRect().top),
      ]
      if (!c || !mark) throw new Error('no card')
      const y = mark.y + mark.height / 2
      expect(y < c.y || y > c.y + c.height, JSON.stringify([c, mark])).toBe(true)
      expect(c.y).toBeGreaterThanOrEqual(0)
      expect(c.y + c.height).toBeLessThanOrEqual(top + 1)
      expect(y).toBeLessThan(top)
    }).toPass()
    // Under the sheet at its full height, and back.
    const ownsItsPlace = () =>
      card.evaluate((e) => {
        const { x, y, width, height } = e.getBoundingClientRect()
        return e.contains(document.elementFromPoint(x + width / 2, y + height / 2))
      })
    await handle(page).press('ArrowUp')
    await handle(page).press('ArrowUp')
    await expect.poll(ownsItsPlace).toBe(false)
    await handle(page).press('ArrowDown')
    await handle(page).press('ArrowDown')
    await expect.poll(ownsItsPlace).toBe(true)
    // Clear of the top row.
    await page.getByRole('button', { name: 'Close point readout' }).click()
    await expect(card).toHaveCount(0)
  })

  test('moves at once with reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page)
    const low = await covered(page)
    await handle(page).click()
    await frameDrawn(page)
    const atOnce = await sheet(page).evaluate((e) => innerHeight - e.getBoundingClientRect().top)
    expect(atOnce).toBeCloseTo(await covered(page), 0)
    expect(atOnce).toBeGreaterThan(low + 100)
    await handle(page).press('ArrowDown')
    await drag(page, -100, 4)
    expect((await covered(page)) - low).toBeGreaterThan(60)
    await page.mouse.up()
  })

  test('keeps the scale and the "i" still, and covers them as it rises', async ({ page }) => {
    await open(page)
    const corner = page.locator('.maplibregl-ctrl-bottom-right')
    const scale = corner.locator('.map-scale')
    const info = corner.locator('.maplibregl-ctrl-attrib-button')
    await expect(scale).toBeVisible()
    await covered(page)
    const before = [await scale.boundingBox(), await info.boundingBox()]
    expect(await hidden(page, '.maplibregl-ctrl-attrib-button')).toEqual([])
    // Just over the sheet, and the scale just left of the "i".
    const top = await sheet(page).evaluate((e) => e.getBoundingClientRect().top)
    expect((before[1]?.y ?? 0) + (before[1]?.height ?? 0)).toBeLessThanOrEqual(top)
    expect(before[0]?.x ?? 0).toBeLessThan(before[1]?.x ?? 0)

    await handle(page).click()
    await covered(page)
    expect([await scale.boundingBox(), await info.boundingBox()]).toEqual(before)
    expect(await hidden(page, '.maplibregl-ctrl-attrib-button')).not.toEqual([])
  })

  test('goes down on a press on the map, and keeps the point readout', async ({ page }) => {
    await open(page)
    await handle(page).click()
    await covered(page)
    await page.mouse.click(120, 260)
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    await expect(page.getByRole('button', { name: 'Close point readout' })).toBeVisible()
  })

  test('keeps its height in another view, and lowers for the keyboard on what it covers', async ({
    page,
  }) => {
    await open(page)
    await handle(page).click()
    await pickView(page, 'Slope')
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    // The sheet is over the top row, which the keyboard still reaches: once there, it is in sight.
    await settled(sheet(page))
    await viewPicker(page).press('Enter')
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
    await viewList(page).getByRole('button', { name: 'Elevation', exact: true }).press('Enter')
    await expect(sheet(page)).toHaveAttribute('data-at', 'low')
  })

  test('scrolls only at the full height, and goes down from the top of its words', async ({
    page,
  }) => {
    await open(page, { width: 320, height: 568 })
    await pickView(page, 'Slope')
    const body = sheet(page).locator('.view-sheet__body')
    await expect(body).toHaveCSS('overflow-y', 'hidden')
    await handle(page).press('ArrowUp')
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'full')
    await expect(body).toHaveCSS('overflow-y', 'auto')
    await expect(body).toHaveCSS('scrollbar-width', 'none')
    await expect(sheet(page).getByRole('link', { name: 'Avalanche bulletins' })).toBeVisible()
  })

  test('shows what a computer keeps behind the "i" higher up, with no "i"', async ({ page }) => {
    await open(page)
    await pickView(page, 'Slope')
    await expect(sheet(page).getByRole('button', { name: 'Slope details' })).toHaveCount(0)
    const detail = sheet(page).getByText('Elevation data: Mapterhorn.')
    // At the low height what is further down is not drawn.
    await expect(page.locator('.view-sheet__body')).toHaveCSS('opacity', '0')
    await handle(page).press('ArrowUp')
    await covered(page)
    await expect(detail).toBeInViewport({ ratio: 1 })
  })

  test('says the name of the view at every height', async ({ page }) => {
    await open(page)
    for (const view of ['Slope', 'Avalanche', 'Filter'] as const) {
      await pickView(page, view)
      const title = sheet(page).getByRole('heading', { name: new RegExp(`^${view}`) })
      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp']) {
        await handle(page).press(key)
        await covered(page)
        await expect(title).toBeInViewport({ ratio: 1 })
      }
      await handle(page).press('ArrowDown')
      await handle(page).press('ArrowDown')
    }
  })

  for (const size of PHONES) {
    test(`keeps the filter at the foot and brings it back at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await open(page, size)
      await pickView(page, 'Filter')
      // It opens raised, with what sets it whole on the screen and nothing over it.
      await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
      await covered(page)
      expect(await hidden(page, '.filter-rose, .filter-rose g text')).toEqual([])
      expect(await hidden(page, '.filter-note')).toEqual([])
      await sheet(page).getByRole('button', { name: 'N', exact: true }).click()

      await drag(page, 600, 12)
      await page.waitForTimeout(150)
      await page.mouse.up()
      await expect(sheet(page)).toHaveAttribute('data-at', 'low')
      await covered(page)
      // Still set, and said; what sets it is out of the way of the keyboard too.
      await expect(sheet(page).getByText('N, 30–45°')).toBeInViewport({ ratio: 1 })
      expect(await hidden(page, '.filter-note')).toEqual([])
      await expect(page.locator('.filter--sheet')).toBeHidden()
      await expect(page.getByRole('button', { name: 'Map view: Filter' })).toBeVisible()

      await drag(page, -230, 8)
      await page.waitForTimeout(150)
      await page.mouse.up()
      await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
      await expect(page.locator('.filter--sheet')).toBeVisible()

      // Picked again at the low height, it rises.
      await handle(page).press('ArrowDown')
      await expect(sheet(page)).toHaveAttribute('data-at', 'low')
      await pickView(page, 'Filter')
      await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    })
  }

  for (const size of PHONES) {
    test(`shows the warnings at the low height at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await open(page, size, ON_ICE_VIEW)
      for (const view of VIEWS) {
        await pickView(page, view)
        if (view === 'Filter') await closeFilter(page)
        await expect(sheet(page).locator('.glacier-note'), view).toBeVisible()
        await covered(page)
        await expect
          .poll(() => hidden(page, '.view-sheet__peek :is(.legend__note, .filter-note)'), {
            message: view,
          })
          .toEqual([])
        const colours = '.view-sheet__strip > *'
        if (await page.locator(colours).count())
          expect(await hidden(page, colours), view).toEqual([])
      }
    })
  }
})

test.describe('a computer', { tag: '@computer-size' }, () => {
  test('has the same tabs in a panel that stays open, with no handle and no zones', async ({
    page,
  }) => {
    await open(page, { width: 1440, height: 900 })
    await expect(handle(page)).toHaveCount(0)
    await expect(page.getByRole('radio', { name: 'Europe' })).toHaveCount(0)
    for (const tab of ['line', 'places', 'view'] as const) {
      await showTab(page, tab)
      await expect(sheet(page).locator('.view-sheet__peek')).toBeInViewport()
    }
  })

  test('a window made wide and narrow again leaves each layout as it opens', async ({ page }) => {
    const phone = { width: 600, height: 800 }
    await open(page, phone)
    await pickView(page, 'Slope')
    await raise(page)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.mouse.click(900, 400)
    await expect(sheet(page)).not.toHaveAttribute('style', /./)
    await expect(sheet(page).getByText('Slope is not avalanche danger.')).toBeInViewport({
      ratio: 1,
    })
    // The filter is used and not only read: on a phone, picking it raises the sheet.
    await pickView(page, 'Filter')
    await page.setViewportSize(phone)
    await pickView(page, 'Relief')
    await pickView(page, 'Filter')
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(sheet(page)).not.toHaveAttribute('style', /./)
    await page.setViewportSize({ width: 1280, height: 480 })
    await expect(page.getByRole('button', { name: /^Edit filter/ })).toBeVisible()
  })

  test('the keyboard stays on Draw when its panel becomes the one of the line', async ({
    page,
  }) => {
    await open(page, { width: 1440, height: 900 })
    await showTab(page, 'line')
    const draw = page.getByRole('button', { name: 'Draw', exact: true })
    await draw.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('.draw-tools__button').first()).toBeVisible()
    await expect(page.locator('.line-buttons button').first()).toBeFocused()
  })

  test('offers more only where a view has more to say', async ({ page }) => {
    await open(page, { width: 1440, height: 900 })
    const more = sheet(page).getByRole('button', { name: 'More about this view' })
    await expect(more).toHaveCount(0)
    await pickView(page, 'Slope')
    await more.click()
    await expect(sheet(page).getByRole('link', { name: 'Avalanche bulletins' })).toBeVisible()
    await showTab(page, 'line')
    await expect(more).toHaveCount(0)
  })

  test('says the name of the view once, in the button that opens the list', async ({ page }) => {
    await open(page, { width: 1440, height: 900 })
    await pickView(page, 'Slope')
    const picker = await viewPicker(page).boundingBox()
    const panel = await sheet(page).boundingBox()
    if (!picker || !panel) throw new Error('not on screen')
    // Inside the panel, in its first row.
    expect(picker.x).toBeGreaterThanOrEqual(panel.x)
    expect(picker.y).toBeGreaterThanOrEqual(panel.y)
    expect(picker.x + picker.width).toBeLessThan(panel.x + panel.width)
    await expect(sheet(page).getByRole('heading', { name: 'Slope' })).toHaveClass('visually-hidden')
    const title = await sheet(page).locator('.view-sheet__strip').boundingBox()
    expect(title?.y).toBeGreaterThanOrEqual(picker.y + picker.height)
  })

  test('is as wide as its edge is dragged, up to the compass, and is so after a reload', async ({
    page,
  }) => {
    await open(page, { width: 1000, height: 800 })
    const edge = page.getByRole('separator', { name: 'Width of the panel' })
    const width = async () => Math.round((await sheet(page).boundingBox())?.width ?? 0)
    expect(await width()).toBe(360)
    const at = await edge.boundingBox()
    if (!at) throw new Error('no edge')
    const [x, y] = [at.x + 5, at.y + at.height / 2]
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 50, y, { steps: 3 })
    expect(await width()).toBe(410)
    await page.mouse.move(x + 600, y, { steps: 3 })
    await page.mouse.up()
    expect(await width()).toBe(444)
    const compass = await page.locator('.compass').boundingBox()
    expect(16 + 444).toBeLessThan(compass?.x ?? 0)
    await edge.press('ArrowLeft')
    expect(await width()).toBe(424)
    await expect(edge).toHaveAttribute('aria-valuenow', '424')
    // The same in the other tabs, and the next time.
    await showTab(page, 'places')
    expect(await width()).toBe(424)
    await page.reload()
    await expect(sheet(page)).toBeVisible()
    expect(await width()).toBe(424)
    // A window made wide gives the edge its room, with the width it had.
    await page.setViewportSize({ width: 1440, height: 800 })
    await expect(edge).toHaveAttribute('aria-valuemax', '640')
    await edge.press('ArrowRight')
    expect(await width()).toBe(444)
    await edge.dblclick({ position: { x: 5, y: 20 } })
    expect(await width()).toBe(360)
  })

  test('the wheel scrolls the charts of a line from any place in its panel', async ({ page }) => {
    await open(page, { width: 1440, height: 800 })
    await openLine(page)
    const body = sheet(page).locator('.view-sheet__body')
    const head = sheet(page).locator('.view-sheet__head')
    await expect
      .poll(() => body.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(100)
    for (const part of [viewPicker(page), head, body]) {
      await body.evaluate((el) => {
        el.scrollTop = 0
      })
      await part.hover({ position: part === head ? { x: 150, y: 60 } : { x: 60, y: 20 } })
      await page.mouse.wheel(0, 100)
      await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(50)
    }
    // Where the head leaves the charts next to no room, all of it scrolls.
    await page.setViewportSize({ width: 1440, height: 560 })
    await expect(sheet(page)).toHaveAttribute('data-tight')
    const all = sheet(page).locator('.view-sheet__all')
    await head.hover({ position: { x: 150, y: 60 } })
    await page.mouse.wheel(0, 100)
    await expect.poll(() => all.evaluate((el) => el.scrollTop)).toBeGreaterThan(50)
  })

  test('the bar grows for the search, and is small again without it', async ({ page }) => {
    await open(page, { width: 1440, height: 900 })
    const bar = async () => {
      const { x = 0, width = 0 } = (await page.locator('.sheet-tabs').boundingBox()) ?? {}
      expect(x + width / 2).toBeCloseTo(720, 0)
      return width
    }
    const button = page.getByRole('button', { name: 'Search', exact: true })
    const small = await bar()
    const ball = await button.boundingBox()
    expect(ball?.width).toBe(ball?.height)
    await button.click()
    await expect(page.getByRole('combobox', { name: 'Search places' })).toBeFocused()
    await expect.poll(bar).toBe(small + 264)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    // A press on a tab is not lost while the bar gets smaller.
    const places = await page.locator('.sheet-tabs label').nth(2).boundingBox()
    await page.mouse.move((places?.x ?? 0) + 20, (places?.y ?? 0) + 20)
    await page.mouse.down()
    await settled(page.locator('.sheet-tabs'))
    await page.mouse.up()
    await expect(sheet(page).getByRole('heading', { name: 'Places' })).toBeVisible()
    await expect(button).toBeVisible()
    await expect.poll(bar).toBe(small)
  })

  test('keeps the separate legend on a low window', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 })
    await page.goto('/')
    await expect(page.locator('.legend')).toBeVisible()
    await expect(sheet(page)).toHaveCount(0)
  })
})

const NAME = 'A long day out from the hut to the lake and over the pass'
async function openLine(page: Page) {
  await openGpx(page, {
    name: 'line.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      `<gpx version="1.1" creator="test"><trk><name>${NAME}</name><trkseg>` +
        '<trkpt lat="42.63" lon="0.65"><ele>2000</ele></trkpt>' +
        '<trkpt lat="42.64" lon="0.66"><ele>2400</ele></trkpt></trkseg></trk></gpx>',
    ),
  })
  await expect(page.locator(LINE)).toBeVisible()
  await settled(sheet(page))
}
const said = (page: Page, text: string) =>
  sheet(page).locator('.view-sheet__peek').getByText(text, { exact: false })

test.describe('a line in the phone sheet', { tag: '@phone-size' }, () => {
  for (const size of PHONES) {
    test(`both tabs say their warnings at the low height at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await mockBulletin(page)
      await open(page, size, ON_ICE_VIEW)
      await openLine(page)
      for (const [view, notes] of [
        ['Slope', ['Slope is not avalanche danger.']],
        ['Winter', ["Simulated snow, not today's."]],
        ['Avalanche', ['Danger 1 is not zero danger.', 'Tue 22 Dec']],
      ] as const) {
        // Picking a view shows what it says; the line stays on the map.
        await pickView(page, view)
        await expect(sheet(page)).toHaveClass(new RegExp(`view-sheet--${view.toLowerCase()}`))
        for (const tab of ['view', 'line'] as const) {
          await showTab(page, tab)
          await settled(sheet(page))
          await expect(sheet(page)).toHaveAttribute('data-at', 'low')
          const warning = 'Terrain above and beside the line can avalanche too.'
          for (const note of [...notes, warning]) {
            // The date of a view is beside its title in its own tab.
            const text =
              tab === 'view' && note === 'Tue 22 Dec'
                ? sheet(page).getByText(note)
                : said(page, note)
            // Not 1: Safari's engine rounds a box that is whole to a little less.
            await expect(text.first(), `${view}, ${tab}: ${note}`).toBeInViewport({ ratio: 0.999 })
          }
          await expect
            .poll(
              () => hidden(page, `${SHEET} .view-sheet__peek :is(p, dd, li)`),
              `${view}, ${tab}`,
            )
            .toEqual([])
          // The scale is over the sheet, and the tabs over its foot.
          const top = (await sheet(page).boundingBox())?.y ?? 0
          const scale = await page.locator('.map-scale').boundingBox()
          expect((scale?.y ?? 0) + (scale?.height ?? 0)).toBeLessThanOrEqual(top)
        }
      }
    })
  }

  test('has the actions at every height, and the charts, the trim and the link higher up', async ({
    page,
  }) => {
    await open(page)
    await openLine(page)
    const title = sheet(page).getByRole('heading', { name: NAME })
    for (const at of ['low', 'middle', 'full'] as const) {
      await expect(sheet(page)).toHaveAttribute('data-at', at)
      await settled(sheet(page))
      await expect(title).toBeInViewport({ ratio: 1 })
      for (const name of [
        'View from the top',
        'Make a video, poster or card',
        'Export GPX',
        'Remove line',
      ]) {
        const button = sheet(page).getByRole('button', { name })
        await expect(button).toBeInViewport({ ratio: 1 })
        await button.click({ trial: true })
      }
      if (at !== 'full') await handle(page).press('ArrowUp')
    }
    await showCharts(page)
    for (const part of [
      sheet(page).getByRole('button', { name: 'Copy link' }),
      sheet(page).getByRole('slider', { name: 'Line profile' }),
      sheet(page).getByRole('slider', { name: 'Trim start' }),
      sheet(page).locator('.view-sheet__body').getByText('Elevation from the file'),
      sheet(page).getByRole('link', { name: 'Avalanche bulletins' }),
    ]) {
      await part.scrollIntoViewIfNeeded()
      await expect(part).toBeInViewport({ ratio: 0.95 })
      const box = await part.boundingBox()
      const tabs = await page.locator('.sheet-tabs').boundingBox()
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(tabs?.y ?? 0)
    }
  })

  test('a tab keeps the height of the other, by finger or by keyboard, and the view is back without the line', async ({
    page,
  }) => {
    await open(page)
    const low = await covered(page)
    await openLine(page)
    await handle(page).press('ArrowUp')
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await page.locator('.sheet-tabs label').first().click()
    await expect(sheet(page)).toHaveClass(/view-sheet--relief/)
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await page.locator('.sheet-tabs input[value="view"]').press('ArrowRight')
    await expect(sheet(page)).toHaveClass(/view-sheet--line/)
    await expect(sheet(page)).toHaveAttribute('data-at', 'middle')
    await handle(page).press('ArrowDown')
    await page.getByRole('button', { name: 'Remove line' }).click()
    await expect(sheet(page)).toHaveClass(/view-sheet--relief/)
    expect(await covered(page)).toBeCloseTo(low, 0)
  })

  test('the card of a region stands in its place, with the warning of the line', async ({
    page,
  }) => {
    await mockBulletin(page)
    await open(page, undefined, '/#8/42.35/0.9')
    await openLine(page)
    await pickView(page, 'Avalanche')
    await page.evaluate(() => window.__ubacMap?.jumpTo({ center: [0.9, 42.5], zoom: 8 }))
    await tapRegion(page, 'ES-CT-RF')
    const card = page.locator('.region-card')
    await expect(card).toBeVisible()
    await expect(sheet(page)).toBeHidden()
    await expect(page.locator('.sheet-tabs')).toBeHidden()
    for (const size of PHONES) {
      await page.setViewportSize(size)
      await expect(
        card.getByText('Terrain above and beside the line can avalanche too.'),
      ).toBeInViewport({ ratio: 1 })
    }
    await page.keyboard.press('Escape')
    await expect(page.locator('.sheet-tabs')).toBeVisible()
  })

  test('the tab of the line says that the colours of the view are not all there', async ({
    page,
  }) => {
    await page.route(/slope.*\.pmtiles/, (route) => route.fulfill({ status: 503 }))
    await open(page, undefined, ON_ICE_VIEW)
    await openLine(page)
    await pickView(page, 'Slope')
    await showTab(page, 'line')
    const notice = said(page, 'Colours incomplete')
    await expect(notice).toBeInViewport({ ratio: 1, timeout: 60_000 })
    // The words that follow start a sentence of their own.
    expect(await notice.evaluate((element) => getComputedStyle(element, '::after').content)).toBe(
      '"."',
    )
  })

  test('a phone turned on its side keeps what was being done with the line', async ({ page }) => {
    await open(page)
    await openLine(page)
    await showCharts(page)
    await page.getByRole('button', { name: 'Copy link' }).click()
    await page.getByRole('textbox', { name: 'Name' }).fill('Sunday')
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(page.locator('.track-panel')).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Sunday')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Make a video, poster or card' }).click()
    const poster = page.getByRole('dialog').getByRole('radio', { name: 'Poster' })
    await poster.check()
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(poster).toBeChecked()
  })
})
