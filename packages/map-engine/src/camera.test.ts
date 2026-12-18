import { describe, expect, it } from 'vitest'
import { clampHashZoom, MAP_MIN_ZOOM, views } from './camera'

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

describe('clampHashZoom', () => {
  it('raises a deep link below the minimum zoom to the minimum', () => {
    expect(clampHashZoom('#2/0/0')).toBe('#5/0/0')
    expect(clampHashZoom('#0.5/42.6/1.5/-18/62')).toBe('#5/42.6/1.5/-18/62')
  })

  it('keeps any other parameters after the view', () => {
    expect(clampHashZoom('#3/42.6/1.5&layer=slope')).toBe('#5/42.6/1.5&layer=slope')
  })

  it('leaves a view at or above the minimum alone', () => {
    expect(clampHashZoom('#5/0/0')).toBeNull()
    expect(clampHashZoom('#11.6/42.62/1.55/-18/62')).toBeNull()
  })

  it('leaves an empty or malformed hash to MapLibre', () => {
    expect(clampHashZoom('')).toBeNull()
    expect(clampHashZoom('#')).toBeNull()
    expect(clampHashZoom('#about')).toBeNull()
    expect(clampHashZoom('#x/0/0')).toBeNull()
    expect(clampHashZoom('#2/0')).toBeNull()
    // A named hash (`hash: 'map'`) is not the format this app uses.
    expect(clampHashZoom('#map=2/0/0')).toBeNull()
  })
})
