import { describe, expect, it } from 'vitest'

/**
 * Card #128, decision of 2026-12-21: store slope in degrees and apply the class threshold after
 * bilinear interpolation only if smoothing never makes a steep face smaller (constitution I).
 * These tests model that drawing (pixel centres at the half-integers, bilinear between them,
 * threshold on the result) and show it does make steep ground smaller, so the class tiles stay.
 */
const THRESHOLD = 45

/** Bilinear value at `(x, y)` of a grid whose pixel `(i, j)` has its centre at `(i + 0.5, j + 0.5)`. */
function bilinear(grid: number[][], x: number, y: number): number {
  const rows = grid.length
  const cols = grid[0]?.length ?? 0
  const at = (i: number, j: number) =>
    grid[Math.min(rows - 1, Math.max(0, j))]?.[Math.min(cols - 1, Math.max(0, i))] as number
  const gx = x - 0.5
  const gy = y - 0.5
  const i0 = Math.floor(gx)
  const j0 = Math.floor(gy)
  const tx = gx - i0
  const ty = gy - j0
  return (
    at(i0, j0) * (1 - tx) * (1 - ty) +
    at(i0 + 1, j0) * tx * (1 - ty) +
    at(i0, j0 + 1) * (1 - tx) * ty +
    at(i0 + 1, j0 + 1) * tx * ty
  )
}

/** Area, in pixels, of the part of a pixel that stays at or above the threshold after smoothing. */
function steepAreaKept(grid: number[][], pixelX: number, pixelY: number): number {
  const steps = 200
  let kept = 0
  for (let a = 0; a < steps; a++)
    for (let b = 0; b < steps; b++) {
      const v = bilinear(grid, pixelX + (a + 0.5) / steps, pixelY + (b + 0.5) / steps)
      if (v >= THRESHOLD) kept++
    }
  return kept / (steps * steps)
}

const field = (size: number, fill: number) =>
  Array.from({ length: size }, () => Array.from({ length: size }, () => fill))

describe('thresholding after interpolation (rejected)', () => {
  it('keeps the whole pixel when a steep pixel sits in steep ground', () => {
    expect(steepAreaKept(field(5, 50), 2, 2)).toBe(1)
  })

  it('shrinks a lone 47 degree pixel in 20 degree ground to under a tenth of its area', () => {
    const grid = field(5, 20)
    ;(grid[2] as number[])[2] = 47
    const kept = steepAreaKept(grid, 2, 2)
    // Nearest-neighbour class drawing paints all of it (area 1).
    expect(kept).toBeLessThan(0.1)
  })

  it('shrinks a one-pixel steep ridge of 47 degrees between 20 degree slopes to under a fifth', () => {
    const grid = field(5, 20)
    for (const row of grid) row[2] = 47
    expect(steepAreaKept(grid, 2, 2)).toBeLessThan(0.2)
  })
})
