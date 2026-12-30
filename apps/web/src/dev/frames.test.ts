import { describe, expect, it } from 'vitest'
import { dropOld, frameStats } from './frames'

describe('frameStats', () => {
  it('gives the pace and the longest gap between frames', () => {
    // 19 frames of 10 ms and one of 60.
    const times = [0]
    for (let i = 0; i < 19; i++) times.push((times.at(-1) as number) + 10)
    times.push((times.at(-1) as number) + 60)
    expect(frameStats(times)).toEqual({ fps: 80, median: 10, p95: 60, worst: 60 })
  })

  it('has nothing to say before the second frame', () => {
    expect(frameStats([])).toBeUndefined()
    expect(frameStats([5])).toBeUndefined()
  })
})

it('drops the frames of before the span', () => {
  const times = [0, 800, 900, 1100, 2000]
  dropOld(times, 1000)
  expect(times).toEqual([900, 1100, 2000])
})

it('keeps a stop longer than the span', () => {
  const times = [0, 10, 20, 5000]
  dropOld(times, 1000)
  expect(frameStats(times)?.worst).toBe(4980)
})
