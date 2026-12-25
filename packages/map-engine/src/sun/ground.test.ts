import { describe, expect, it } from 'vitest'
import { cellAt, cellOf, cornersOf, FAR_ZOOM, type SunView, sunBlocks, tilesOf } from './ground'
import { SHADE_REACH_M } from './shade'

const PHONE = { width: 390, height: 844 }
const DESK = { width: 1440, height: 900 }
const ANETO = { lng: 0.6567, lat: 42.6311 }

const view = (zoom: number, screen = PHONE, outline: SunView['outline'] = []): SunView => ({
  ...ANETO,
  zoom,
  ...screen,
  outline,
})

const METRES_PER_DEGREE = 111_320

describe('the terrain read for the sun', () => {
  it.each([
    ['phone', 10, PHONE],
    ['phone', 12.4, PHONE],
    ['phone', 15, PHONE],
    ['desk', 10, DESK],
    ['desk', 12.5, DESK],
  ] as const)(
    'covers the middle of the view and 20 km around it (%s, zoom %d)',
    (_, zoom, screen) => {
      const { near, far } = sunBlocks(view(zoom, screen))
      expect(cellAt(near, ANETO.lng, ANETO.lat)).toBeDefined()
      expect(near.cols * near.rows).toBeLessThanOrEqual(16)
      expect(far.cols * far.rows).toBeLessThanOrEqual(16)
      const [[west, north], , [east, south]] = cornersOf(near)
      const [[w, n], , [e, s]] = cornersOf(far)
      const across = METRES_PER_DEGREE * Math.cos((north * Math.PI) / 180)
      expect((west - w) * across).toBeGreaterThan(SHADE_REACH_M * 0.99)
      expect((e - east) * across).toBeGreaterThan(SHADE_REACH_M * 0.99)
      expect((n - north) * METRES_PER_DEGREE).toBeGreaterThan(SHADE_REACH_M * 0.98)
      expect((south - s) * METRES_PER_DEGREE).toBeGreaterThan(SHADE_REACH_M * 0.98)
    },
  )

  it('takes in the ground far away of a tilted view, up to its limit', () => {
    const flat = sunBlocks(view(12)).far
    const tilted = sunBlocks(
      view(12, PHONE, [
        [0.3, 43.4],
        [1, 43.4],
        [0.66, 42.6],
      ]),
    ).far
    expect(tilted.y).toBeLessThan(flat.y)
    const endless = sunBlocks(
      view(12, PHONE, [
        [-20, 60],
        [20, 60],
        [0.66, 42.6],
      ]),
    ).far
    expect(endless.cols).toBeLessThanOrEqual(3)
    expect(endless.rows).toBeLessThanOrEqual(3)
  })

  it('lists its tiles by rows, and knows the size of a cell', () => {
    const block = { z: FAR_ZOOM, x: 256, y: 189, cols: 2, rows: 2 }
    expect(tilesOf(block).map(({ x, y }) => [x, y])).toEqual([
      [256, 189],
      [257, 189],
      [256, 190],
      [257, 190],
    ])
    expect(cellOf(block)).toBeGreaterThan(105)
    expect(cellOf(block)).toBeLessThan(115)
  })

  it('finds the cell of a place, and none outside', () => {
    const block = { z: 1, x: 1, y: 0, cols: 1, rows: 1 }
    expect(cellAt(block, 0, 85.05)).toBe(0)
    expect(cellAt(block, 179.99, 0.01)).toBe(512 * 512 - 1)
    expect(cellAt(block, -1, 10)).toBeUndefined()
  })
})
