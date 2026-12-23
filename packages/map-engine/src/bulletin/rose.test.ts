import { describe, expect, it } from 'vitest'
import { roseSectors } from './rose'

/** The middle of a sector's outer edge, from its path: clockwise from north, in degrees. */
function bearing(path: string): number {
  const found = /L(\S+) (\S+)A\S+ \S+ 0 0 1 (\S+) (\S+)Z/.exec(path)
  if (!found) throw new Error(`Not a sector: ${path}`)
  const [x1, y1, x2, y2] = found.slice(1).map(Number) as [number, number, number, number]
  const degrees = (Math.atan2((x1 + x2) / 2, -(y1 + y2) / 2) * 180) / Math.PI
  return Math.round((degrees + 360) % 360)
}

describe('aspect rose', () => {
  it('has the eight sectors clockwise from north, north up', () => {
    const sectors = roseSectors([], 24)
    expect(sectors.map((s) => s.aspect)).toEqual(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'])
    expect(sectors.map((s) => bearing(s.path))).toEqual([0, 45, 90, 135, 180, 225, 270, 315])
  })

  it('marks the named aspects and no other', () => {
    const named = roseSectors(['N', 'NW'], 24).filter((s) => s.named)
    expect(named.map((s) => s.aspect)).toEqual(['N', 'NW'])
  })
})
