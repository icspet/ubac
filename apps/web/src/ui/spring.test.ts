import { describe, expect, it } from 'vitest'
import {
  advance,
  atRest,
  clampSpan,
  retarget,
  type Spring,
  springFrames,
  squash,
  VIEW_SWITCH_SPRING,
} from './spring'

const FRAME = 1 / 60

/** Runs whole frames until the spring rests or `seconds` of frames have passed. */
function run(spring: Spring, seconds: number) {
  let s = spring
  const xs: number[] = []
  for (let t = 0; t < seconds && !atRest(s); t += FRAME) {
    s = advance(s, FRAME)
    xs.push(s.x)
  }
  return { s, xs }
}

describe('view switcher spring', () => {
  it('uses the reference stiffness with damping that barely overshoots', () => {
    expect(VIEW_SWITCH_SPRING).toEqual({ stiffness: 300, damping: 28 })
  })

  it('settles on the target within a second and a half', () => {
    const { s } = run({ x: 0, v: 0, target: 100 }, 1.5)
    expect(atRest(s)).toBe(true)
    expect(s.x).toBe(100)
    expect(s.v).toBe(0)
  })

  it('overshoots by no more than 2 % of the move', () => {
    const { xs } = run({ x: 0, v: 0, target: 100 }, 2)
    const peak = Math.max(...xs)
    expect(peak).toBeGreaterThan(100)
    expect(peak).toBeLessThan(102)
  })

  it('keeps position and speed when the target changes mid-flight', () => {
    let s: Spring = { x: 0, v: 0, target: 200 }
    for (let i = 0; i < 6; i++) s = advance(s, FRAME)
    const turned = retarget(s, 0)
    expect(turned.x).toBe(s.x)
    expect(turned.v).toBe(s.v)
    expect(turned.v).toBeGreaterThan(0)
    // The next frame carries on from there, no jump back.
    expect(Math.abs(advance(turned, FRAME).x - s.x)).toBeLessThan(Math.abs(s.v) * FRAME + 1)
  })

  it('treats a long stall as one 30 fps frame', () => {
    const start: Spring = { x: 0, v: 0, target: 100 }
    expect(advance(start, 1)).toEqual(advance(start, 1 / 30))
  })

  it('is at rest only near the target and nearly still', () => {
    expect(atRest({ x: 100, v: 0, target: 100 })).toBe(true)
    expect(atRest({ x: 99.5, v: 0, target: 100 })).toBe(false)
    expect(atRest({ x: 100, v: 5, target: 100 })).toBe(false)
  })
})

describe('squash', () => {
  it('leaves a still highlight at its size', () => {
    expect(squash(0)).toEqual({ x: 1, y: 1 })
  })

  it('widens and flattens with speed in either direction', () => {
    const right = squash(140)
    expect(right.x).toBeCloseTo(1.1, 6)
    expect(right.y).toBeCloseTo(0.95, 6)
    expect(squash(-140)).toEqual(right)
  })

  it('stops at 22 % wider and 11 % shorter', () => {
    const fast = squash(10_000)
    expect(fast.x).toBeCloseTo(1.22, 6)
    expect(fast.y).toBeCloseTo(0.89, 6)
  })
})

describe('clampSpan', () => {
  it('leaves a span inside the bounds alone', () => {
    expect(clampSpan(10, 50, 0, 100)).toEqual({ left: 10, width: 50 })
  })

  it('pushes a span that overshoots the end back inside', () => {
    expect(clampSpan(70, 50, 0, 100)).toEqual({ left: 50, width: 50 })
  })

  it('pushes a span that overshoots the start back inside', () => {
    expect(clampSpan(-8, 50, 0, 100)).toEqual({ left: 0, width: 50 })
  })

  it('fits a span wider than the room to the room', () => {
    expect(clampSpan(-10, 140, 4, 104)).toEqual({ left: 4, width: 100 })
  })
})

describe('springFrames', () => {
  const still = (x: number) => ({ x, v: 0, target: x })

  it('starts where the springs are and ends on both targets', () => {
    const frames = springFrames(retarget(still(0), 80), retarget(still(52), 77))
    expect(frames[0]).toEqual({
      pos: { x: 0, v: 0, target: 80 },
      size: { x: 52, v: 0, target: 77 },
    })
    expect(frames.at(-1)).toEqual({ pos: still(80), size: still(77) })
  })

  it('has one frame for a highlight that is already there', () => {
    expect(springFrames(still(4), still(52))).toHaveLength(1)
  })

  it('keeps the speed of a move that is turned half way', () => {
    const out = springFrames(retarget(still(0), 80), still(52))
    const half = out[6] as (typeof out)[number]
    const back = springFrames(retarget(half.pos, 0), half.size)
    expect((back[1]?.pos.x ?? 0) - half.pos.x).toBeGreaterThan(0)
    expect(back.at(-1)?.pos.x).toBe(0)
  })
})
