import { describe, expect, it } from 'vitest'
import { isNotch, WHEEL_FADE_MS, wheelStep } from './wheel'

describe('wheelStep', () => {
  it('gives the whole of a notch, less each frame, and ends', () => {
    let rest = -76
    let given = 0
    let last = Number.POSITIVE_INFINITY
    let frames = 0
    while (rest !== 0) {
      const step = wheelStep(rest, 16)
      given += step.give
      if (step.rest !== 0) expect(Math.abs(step.give)).toBeLessThan(last)
      last = Math.abs(step.give)
      rest = step.rest
      frames++
    }
    expect(given).toBeCloseTo(-76)
    expect(frames * 16).toBeLessThan(900)
  })

  it('goes as far in a time whatever the frame rate', () => {
    let rest = 100
    for (let i = 0; i < 12; i++) rest = wheelStep(rest, WHEEL_FADE_MS / 12).rest
    expect(rest).toBeCloseTo(wheelStep(100, WHEEL_FADE_MS).rest)
  })
})

describe('isNotch', () => {
  it('tells a wheel with notches from a trackpad and from a pinch', () => {
    expect(isNotch(-120, false)).toBe(true)
    expect(isNotch(240, false)).toBe(true)
    expect(isNotch(-9, false)).toBe(false)
    expect(isNotch(0, false)).toBe(false)
    expect(isNotch(undefined, false)).toBe(false)
    expect(isNotch(120, true)).toBe(false)
  })
})
