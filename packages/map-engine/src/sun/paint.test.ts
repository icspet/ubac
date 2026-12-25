import { describe, expect, it } from 'vitest'
import { holeOf, paintShade } from './paint'
import { SHADE, SUN, UNKNOWN } from './shade'

const pixelsOf = (rgba: Uint8ClampedArray) =>
  Array.from({ length: rgba.length / 4 }, (_, i) => [...rgba.subarray(i * 4, i * 4 + 4)])

describe('the picture of the shade', () => {
  it('leaves the sun clear, and marks shade and unknown ground apart', () => {
    const [sun, shade, unknown] = pixelsOf(paintShade(new Uint8Array([SUN, SHADE, UNKNOWN]), 3))
    expect(sun).toEqual([0, 0, 0, 0])
    const [red = 0, , blue = 0, opacity] = shade as number[]
    expect(blue).toBeGreaterThan(red)
    expect(opacity).toBeGreaterThan(128)
    expect(unknown?.[3]).toBeGreaterThan(128)
    // Much lighter than the shade.
    expect((unknown?.[0] ?? 0) - red).toBeGreaterThan(100)
  })

  it('leaves out what the finer picture covers', () => {
    const hole = holeOf(
      { z: 11, x: 5, y: 6, cols: 2, rows: 1 },
      { z: 9, x: 1, y: 1, cols: 1, rows: 1 },
      4,
    )
    expect(hole).toEqual({ x: 1, y: 2, width: 2, height: 1 })
    const drawn = pixelsOf(paintShade(new Uint8Array(16).fill(SHADE), 4, hole))
    expect(drawn.flatMap(([, , , opacity], i) => (opacity === 0 ? [i] : []))).toEqual([9, 10])
  })
})
