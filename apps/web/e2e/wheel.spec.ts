import { mockMapterhorn } from './mapterhorn-mock'
import { expect, type Page, test } from './test'

test.use({ map: 'light' })
test.skip(({ isMobile }) => isMobile, 'a phone has no wheel')

const NOTCH = 120
const HASH = '#10/42.6314/0.6563'

async function open(page: Page) {
  await mockMapterhorn(page)
  await page.goto(`/${HASH}`)
  await page.locator('[data-map-ready]').waitFor()
  const box = await page.locator('.map').boundingBox()
  if (!box) throw new Error('map has no box')
  const pointer = { x: box.width / 2 + 200, y: box.height / 2 + 100 }
  await page.mouse.move(box.x + pointer.x, box.y + pointer.y)
  return pointer
}

const zoom = (page: Page) => page.evaluate(() => window.__ubacMap?.getZoom() ?? 0)
const still = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.__ubacMap?.isMoving())).toBe(false)

test('a wheel zooms in one movement, round the pointer', async ({ page }) => {
  const pointer = await open(page)
  const under = () =>
    page.evaluate((p) => window.__ubacMap?.unproject([p.x, p.y]).toArray(), pointer)
  const before = await under()
  await page.evaluate(() => {
    const seen: number[] = []
    Object.assign(window, { seenZooms: seen })
    window.__ubacMap?.on('zoom', () => seen.push(window.__ubacMap?.getZoom() ?? 0))
  })
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -NOTCH)
  await expect.poll(() => zoom(page)).toBeGreaterThan(10.7)
  await still(page)
  expect(await zoom(page)).toBeLessThan(11.4)
  const seen = await page.evaluate(() => (window as unknown as { seenZooms: number[] }).seenZooms)
  expect(seen).toEqual([...seen].sort((a, b) => a - b))
  const after = await under()
  expect(after?.[0]).toBeCloseTo(before?.[0] ?? 0, 3)
  expect(after?.[1]).toBeCloseTo(before?.[1] ?? 0, 3)
})

test('the other way answers at once, and pressing the map stops it', async ({ page }) => {
  await open(page)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -NOTCH)
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, NOTCH)
  await expect.poll(() => zoom(page)).toBeLessThan(10)
  await page.mouse.down()
  const pressed = await zoom(page)
  await page.mouse.up()
  await still(page)
  expect(Math.abs((await zoom(page)) - pressed)).toBeLessThan(0.1)
})

test('gives way at once to another move of the map', async ({ page }) => {
  await open(page)
  await page.evaluate(() => window.__ubacMap?.jumpTo({ bearing: 90 }))
  await page.evaluate(async () => {
    const map = window.__ubacMap
    const canvas = map?.getCanvasContainer()
    const wheel = new WheelEvent('wheel', {
      deltaY: -100,
      clientX: 700,
      clientY: 500,
      cancelable: true,
    })
    Object.defineProperty(wheel, 'wheelDeltaY', { value: 120 })
    for (let i = 0; i < 4; i++) canvas?.dispatchEvent(wheel)
    // A tenth of a second later most of the turn is still to be given.
    await new Promise((resolve) => setTimeout(resolve, 100))
    map?.easeTo({ bearing: 0, duration: 400 })
  })
  await still(page)
  expect(await page.evaluate(() => window.__ubacMap?.getBearing())).toBeCloseTo(0, 3)
})

test('leaves a scroll that is not in whole notches to the map', { tag: '@real-map' }, async ({
  page,
}) => {
  await open(page)
  // Not a whole notch: MapLibre eases it, and on a slow machine its move begins with no event of
  // the user's when the zoom is half done.
  await page.evaluate(() => {
    const map = window.__ubacMap
    const begin = () => {
      if (!map?.scrollZoom.isActive()) return
      map.off('zoom', begin)
      map.fire('movestart')
    }
    map?.on('zoom', begin)
    const wheel = new WheelEvent('wheel', {
      deltaY: -150,
      clientX: 700,
      clientY: 500,
      bubbles: true,
      cancelable: true,
    })
    Object.defineProperty(wheel, 'wheelDeltaY', { value: 171 })
    map?.getCanvasContainer().dispatchEvent(wheel)
  })
  // Its own zoom for 150 pixels is a quarter of a level.
  await expect.poll(() => zoom(page)).toBeGreaterThan(10.2)
})
