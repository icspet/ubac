import { describe, expect, it } from 'vitest'
import type { TerrainFilter } from './filter'
import { farLimits, matchFar } from './filter-far'

const of = (slopeMin?: number, slopeMax?: number): TerrainFilter => ({
  sectors: [],
  slopeMin,
  slopeMax,
})
/** Flat, gentle relief, as far-off elevation gives it, over ground of the class. */
const match = (filter: TerrainFilter, coarse: number, steepest: number) =>
  matchFar(filter, 2000, coarse, 0, steepest) === 'match'

describe('matchFar', () => {
  it('takes a minimum of 30 or more from the steepest class, not the coarse slope', () => {
    for (const [min, index] of [
      [30, 1],
      [35, 2],
      [40, 3],
      [45, 4],
    ] as const) {
      expect(match(of(min), 12, index)).toBe(true)
      expect(match(of(min), 60, index - 1)).toBe(false)
    }
  })

  it('leaves out a pixel with ground at or past the maximum', () => {
    expect(match(of(30, 45), 20, 3)).toBe(true)
    expect(match(of(30, 45), 20, 4)).toBe(false)
    expect(match(of(30, 35), 20, 1)).toBe(true)
    expect(match(of(30, 35), 20, 2)).toBe(false)
    expect(match(of(undefined, 30), 20, 0)).toBe(true)
    expect(match(of(undefined, 30), 20, 1)).toBe(false)
  })

  it('never marks ground of 30 or more under a maximum below 30', () => {
    for (const max of [5, 20, 25]) {
      for (const index of [1, 2, 3, 4]) expect(match(of(undefined, max), 0, index)).toBe(false)
    }
    expect(match(of(undefined, 5), 4, 0)).toBe(true)
    expect(match(of(undefined, 5), 6, 0)).toBe(false)
  })

  it('takes a limit under 30 from the coarse slope', () => {
    expect(match(of(20), 19, 2)).toBe(false)
    expect(match(of(20), 21, 0)).toBe(true)
    expect(match(of(20, 25), 24, 0)).toBe(true)
    expect(match(of(20, 25), 26, 0)).toBe(false)
  })

  it('guards a minimum of 50 with the 45 class and takes the limit from the coarse slope', () => {
    expect(match(of(50), 55, 3)).toBe(false)
    expect(match(of(50), 45, 4)).toBe(false)
    expect(match(of(50), 51, 4)).toBe(true)
  })

  it('takes elevation and aspect from the coarse relief', () => {
    const filter = { ...of(30), sectors: ['N' as const], elevationMin: 2000 }
    expect(matchFar(filter, 2100, 20, 0, 1)).toBe('match')
    expect(matchFar(filter, 1900, 20, 0, 1)).toBe('no-match')
    expect(matchFar(filter, 2100, 20, 180, 1)).toBe('no-match')
    // Ground with no aspect in the coarse relief is left out.
    expect(matchFar(filter, 2100, 3, Number.NaN, 1)).toBe('no-match')
  })

  it('tells no data apart', () => {
    expect(matchFar(of(30), 2000, Number.NaN, 0, 1)).toBe('no-data')
  })

  it('says which limits are left to the coarse slope', () => {
    expect(farLimits(of(30, 45))).toMatchObject({ classMin: 1, classMax: 4 })
    expect(farLimits(of(30, 45)).coarse).toMatchObject({
      slopeMin: undefined,
      slopeMax: undefined,
    })
    expect(farLimits(of(5, 25))).toMatchObject({ classMin: 0, classMax: 1 })
    expect(farLimits(of(5, 25)).coarse).toMatchObject({ slopeMin: 5, slopeMax: 25 })
  })
})
