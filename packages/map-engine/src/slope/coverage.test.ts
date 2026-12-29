import { describe, expect, it } from 'vitest'
import { viewSamplePoints } from './coverage'

describe('viewSamplePoints', () => {
  const W = 1000
  const H = 800
  const MARGIN = 3
  const has = (pts: readonly (readonly [number, number])[], x: number, y: number) =>
    pts.some(([px, py]) => Math.abs(px - x) < 1e-6 && Math.abs(py - y) < 1e-6)

  it('samples the centre, the corners, the edge midpoints and three points along the top', () => {
    const pts = viewSamplePoints(W, H, 0, 36.87)
    expect(has(pts, W / 2, H / 2)).toBe(true)
    for (const x of [0, W]) for (const y of [MARGIN, H]) expect(has(pts, x, y)).toBe(true)
    expect(has(pts, W / 2, H)).toBe(true)
    expect(has(pts, 0, (MARGIN + H) / 2)).toBe(true)
    expect(has(pts, W, (MARGIN + H) / 2)).toBe(true)
    for (const x of [W / 4, W / 2, (3 * W) / 4]) expect(has(pts, x, MARGIN)).toBe(true)
    expect(pts).toHaveLength(11)
  })

  it('keeps the top row below the horizon when the sky shows, as MapLibre getBounds does', () => {
    // Camera distance 1.5 H at 36.87 degrees; horizon above centre = 1.5 H * 0.85 * tan(10 degrees).
    const horizon = 1.5 * H * 0.85 * Math.tan((10 * Math.PI) / 180)
    const top = H / 2 - horizon + MARGIN
    expect(top).toBeGreaterThan(MARGIN)
    const pts = viewSamplePoints(W, H, 80, 36.87)
    expect(Math.min(...pts.map(([, y]) => y))).toBeCloseTo(top, 1)
  })

  it('uses the whole screen when there is no sky', () => {
    const pts = viewSamplePoints(W, H, 60, 36.87)
    expect(Math.min(...pts.map(([, y]) => y))).toBe(MARGIN)
  })
})
