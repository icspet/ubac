import { mapViews } from '@ubac/map-engine'
import { describe, expect, it } from 'vitest'
import { type Drawing, icons, iconUrl } from './icons'

/** What can be selected or active, so it has a filled drawing too (#265). */
const SELECTABLE = ['draw', 'gpx', 'contours', 'tilt', 'location', 'eye'] as const
const ACTIONS = [
  'search',
  'info',
  'calendar',
  'close',
  'back',
  'export',
  'undo',
  'clear',
  'done',
  'centre',
  'open',
  'link',
] as const

describe('the icon set', () => {
  it('gives every map view one full drawing', () => {
    for (const { id } of mapViews) {
      const drawing: Drawing = icons[id]
      expect(drawing).not.toHaveProperty('line')
      expect('solid' in drawing || 'stroke' in drawing, id).toBe(true)
    }
  })

  it('gives every other name a line drawing', () => {
    const views = new Set<string>(mapViews.map((view) => view.id))
    for (const [name, drawing] of Object.entries(icons)) {
      if (!views.has(name))
        expect(drawing, name).toHaveProperty('line', expect.stringMatching(/^M/))
    }
  })

  it('has a filled drawing for Draw, GPX, the contour lines, 3D, the location and the view from the top', () => {
    for (const name of SELECTABLE) expect(icons[name]).toHaveProperty('filled')
  })

  it('keeps actions and the "i" to line', () => {
    for (const name of ACTIONS) expect(icons[name]).not.toHaveProperty('filled')
  })

  it('gives CSS the same drawing as a URL', () => {
    expect(decodeURIComponent(iconUrl('info'))).toContain(icons.info.line)
  })
})
