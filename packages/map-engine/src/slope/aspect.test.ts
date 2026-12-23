import { describe, expect, it } from 'vitest'
import { ASPECT_MIN_SLOPE, slopeDegreesPadded } from './slope'

const SIZE = 32
const CELL = 10

/** Aspect and slope of a surface given in metres: x east and y south of the first pixel. */
function terrain(surface: (east: number, south: number) => number) {
  const padded = new Float32Array((SIZE + 2) ** 2)
  for (let y = -1; y <= SIZE; y++) {
    for (let x = -1; x <= SIZE; x++) {
      padded[(y + 1) * (SIZE + 2) + x + 1] = surface(x * CELL, y * CELL)
    }
  }
  const aspect = new Float32Array(SIZE * SIZE)
  const slope = slopeDegreesPadded(padded, SIZE, SIZE, CELL, aspect)
  return { slope, aspect }
}

const apart = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180)
const rad = (deg: number) => (deg * Math.PI) / 180

/** A plane of `slope` degrees that falls towards the compass bearing `facing`. */
const plane = (slope: number, facing: number) => (east: number, south: number) =>
  2000 - Math.tan(rad(slope)) * (east * Math.sin(rad(facing)) - south * Math.cos(rad(facing)))

describe('aspect', () => {
  it('is the compass bearing the ground falls towards, on planes all round', () => {
    for (let facing = 0; facing < 360; facing += 7.5) {
      const { aspect } = terrain(plane(32, facing))
      for (const value of aspect) {
        expect(apart(value, facing)).toBeLessThan(0.01)
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThan(360)
      }
    }
  })

  it('is none under the minimum slope, flat ground included', () => {
    expect(ASPECT_MIN_SLOPE).toBe(5)
    for (const surface of [() => 1500, plane(4.9, 90)]) {
      expect([...terrain(surface).aspect].every(Number.isNaN)).toBe(true)
    }
    expect([...terrain(plane(5.1, 90)).aspect].some(Number.isNaN)).toBe(false)
  })

  // SC-002, against a reference computed another way: on a cone the ground falls straight away
  // from the summit, so the bearing is pure geometry, with no gradient involved.
  it.each([
    ['summit', 1],
    ['bowl', -1],
  ])('is within 10 degrees on 95 %% of a cone (%s) at 20 degrees or more', (_, sign) => {
    const apex = { east: 155, south: 155 }
    for (const steepness of [22, 38, 55]) {
      const { slope, aspect } = terrain(
        (east, south) =>
          3000 - sign * Math.tan(rad(steepness)) * Math.hypot(east - apex.east, south - apex.south),
      )
      const errors: number[] = []
      aspect.forEach((value, i) => {
        if ((slope[i] as number) < 20) return
        const east = (i % SIZE) * CELL - apex.east
        const north = apex.south - Math.floor(i / SIZE) * CELL
        const outwards = (Math.atan2(east, north) * 180) / Math.PI
        errors.push(apart(value, sign === 1 ? outwards : outwards + 180))
      })
      expect(errors.length).toBeGreaterThan(SIZE * SIZE * 0.9)
      expect(errors.filter((e) => e <= 10).length / errors.length).toBeGreaterThanOrEqual(0.95)
    }
  })

  it('refuses an output of the wrong size', () => {
    expect(() => slopeDegreesPadded(new Float32Array(9), 1, 1, CELL, new Float32Array(2))).toThrow(
      'Aspect output',
    )
  })
})
