import { describe, expect, it } from 'vitest'
import { MAP_MIN_ZOOM, views } from './camera'

describe('camera', () => {
  it('stops zooming out at z5, where the Pyrenees or the Alps still fit', () => {
    expect(MAP_MIN_ZOOM).toBe(5)
  })

  it('keeps every named view at or above the minimum zoom', () => {
    for (const [name, view] of Object.entries(views)) {
      expect(view.zoom, name).toBeGreaterThanOrEqual(MAP_MIN_ZOOM)
    }
  })
})
