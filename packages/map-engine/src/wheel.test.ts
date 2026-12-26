import { describe, expect, it } from 'vitest'
import { notchesOf, WHEEL_FADE_MS, wheelStep } from './wheel'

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
    const leftAfter = (frames: number) => {
      let rest = 100
      for (let i = 0; i < frames; i++) rest = wheelStep(rest, WHEEL_FADE_MS / frames).rest
      return rest
    }
    expect(leftAfter(12)).toBeCloseTo(leftAfter(4))
  })

  it('gives no big scroll after a frame that took long', () => {
    expect(wheelStep(100, 600)).toEqual(wheelStep(100, 40))
  })
})

describe('notchesOf', () => {
  const turn = { deltaY: 100, deltaMode: 0, ctrlKey: false }

  it('counts the notches of a wheel, whatever the pixels of each', () => {
    expect(notchesOf({ ...turn, wheelDeltaY: -120 })).toBe(1)
    expect(notchesOf({ ...turn, deltaY: -80, wheelDeltaY: 120 })).toBe(-1)
    expect(notchesOf({ ...turn, deltaY: 6, deltaMode: 1, wheelDeltaY: -240 })).toBe(2)
  })

  it('leaves a trackpad and a pinch alone', () => {
    expect(notchesOf({ ...turn, deltaY: 3, wheelDeltaY: -9 })).toBe(0)
    expect(notchesOf({ ...turn, deltaY: 40, wheelDeltaY: -120 })).toBe(0)
    expect(notchesOf({ ...turn, wheelDeltaY: -120, ctrlKey: true })).toBe(0)
    expect(notchesOf(turn)).toBe(0)
  })
})
