import { mapViews } from '@ubac/map-engine'
import { describe, expect, it } from 'vitest'
import { icons, iconUrl } from './icons'

/** What can be selected or active, so it has a filled drawing too (#265). */
const SELECTABLE = [
  ...mapViews.map((view) => view.id),
  'draw',
  'gpx',
  'contours',
  'tilt',
  'location',
  'eye',
] as const
const ACTIONS = [
  'search',
  'info',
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
  it('gives every name a line drawing', () => {
    for (const drawing of Object.values(icons)) expect(drawing.line).toMatch(/^M/)
  })

  it('has a filled drawing for each view, Draw, GPX, the contour lines, 3D, the location and the view from the top', () => {
    for (const name of SELECTABLE) expect(icons[name]).toHaveProperty('filled')
  })

  it('keeps actions and the "i" to line', () => {
    for (const name of ACTIONS) expect(icons[name]).not.toHaveProperty('filled')
  })

  it('gives CSS the same drawing as a URL', () => {
    expect(decodeURIComponent(iconUrl('info'))).toContain(icons.info.line)
  })
})
