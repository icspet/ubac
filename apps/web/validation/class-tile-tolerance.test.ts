import { describe, expect, it } from 'vitest'
import { classOf, distanceToClass, withinTolerance } from './class-tile-tolerance'

describe('class tolerance for SC-002', () => {
  it('maps degrees to the class index, thresholds belonging to the steeper class', () => {
    expect(classOf(0)).toBe(0)
    expect(classOf(29.99)).toBe(0)
    expect(classOf(30)).toBe(1)
    expect(classOf(34.9)).toBe(1)
    expect(classOf(35)).toBe(2)
    expect(classOf(40)).toBe(3)
    expect(classOf(45)).toBe(4)
    expect(classOf(70)).toBe(4)
  })

  it('is zero inside the interval and counts degrees outside it', () => {
    expect(distanceToClass(32, 1)).toBe(0)
    expect(distanceToClass(36, 1)).toBe(1)
    expect(distanceToClass(28, 1)).toBe(2)
    expect(distanceToClass(50, 4)).toBe(0)
    expect(distanceToClass(41, 4)).toBe(4)
  })

  it('passes under 3 degrees from the interval and fails at 3 or more', () => {
    expect(withinTolerance(27.1, 1)).toBe(true)
    expect(withinTolerance(27, 1)).toBe(false)
    expect(withinTolerance(37.9, 1)).toBe(true)
    expect(withinTolerance(38, 1)).toBe(false)
    // Class 0 and the open top class have only one edge.
    expect(withinTolerance(32.9, 0)).toBe(true)
    expect(withinTolerance(33, 0)).toBe(false)
    expect(withinTolerance(42.1, 4)).toBe(true)
    expect(withinTolerance(42, 4)).toBe(false)
  })
})
