import { describe, expect, it } from 'vitest'
import { ASPECTS } from '../bulletin/read'
import { slopeClass } from './classify'
import { aspectSector, DEFAULT_TERRAIN_FILTER, matchTerrain, type TerrainFilter } from './filter'

const anything: TerrainFilter = { sectors: [] }
/** The Float32 neighbours of a value, the precision slopes are kept in. */
const beside = (value: number, step: -1 | 1) => {
  const floats = new Float32Array([value])
  const bits = new Uint32Array(floats.buffer)
  bits[0] = (bits[0] as number) + step
  return floats[0] as number
}

describe('aspectSector', () => {
  it('centres eight sectors of 45 degrees on the compass points, N across zero', () => {
    ASPECTS.forEach((aspect, i) => {
      expect(aspectSector(i * 45)).toBe(aspect)
    })
    expect(aspectSector(350)).toBe('N')
    expect(aspectSector(10)).toBe('N')
    expect(aspectSector(360)).toBe('N')
  })

  it('gives a boundary to the next sector clockwise', () => {
    ASPECTS.forEach((aspect, i) => {
      const from = (i * 45 + 337.5) % 360
      expect(aspectSector(from)).toBe(aspect)
      expect(aspectSector(from - 0.001)).toBe(ASPECTS[(i + 7) % 8])
    })
  })

  it('has no sector where there is no aspect', () => {
    expect(aspectSector(Number.NaN)).toBeNull()
  })
})

describe('matchTerrain', () => {
  it('opens from 30 to 45 degrees with every aspect and elevation', () => {
    expect(DEFAULT_TERRAIN_FILTER).toEqual({ sectors: [], slopeMin: 30, slopeMax: 45 })
    const match = (slope: number) => matchTerrain(DEFAULT_TERRAIN_FILTER, 2000, slope, 180)
    expect(match(beside(30, -1))).toBe('no-match')
    expect(match(30)).toBe('match')
    expect(match(beside(45, -1))).toBe('match')
    expect(match(45)).toBe('no-match')
  })

  it('agrees with the slope classes at 30, 35, 40 and 45 degrees', () => {
    const bands = [
      [30, 35],
      [35, 40],
      [40, 45],
      [45, undefined],
    ] as const
    for (const [slopeMin, slopeMax] of bands) {
      for (const threshold of [30, 35, 40, 45]) {
        for (const slope of [beside(threshold, -1), threshold, beside(threshold, 1)]) {
          expect(matchTerrain({ sectors: [], slopeMin, slopeMax }, 2000, slope, 0)).toBe(
            slopeClass(slope) === slopeMin ? 'match' : 'no-match',
          )
        }
      }
    }
  })

  it('keeps everything steeper when the top limit is open', () => {
    const steep: TerrainFilter = { sectors: [], slopeMin: 45 }
    for (const slope of [45, 60, 89.9]) {
      expect(matchTerrain(steep, 2000, slope, 0)).toBe('match')
    }
  })

  it('does not filter on an empty condition', () => {
    for (const [elevation, slope, aspect] of [
      [-10, 0, Number.NaN],
      [4800, 89, 200],
    ] as const) {
      expect(matchTerrain(anything, elevation, slope, aspect)).toBe('match')
    }
  })

  it('takes elevation from the minimum up to, not including, the maximum', () => {
    const band: TerrainFilter = { sectors: [], elevationMin: 2200, elevationMax: 2800 }
    const match = (elevation: number) => matchTerrain(band, elevation, 30, 0)
    expect([2199.9, 2200, 2799.9, 2800].map(match)).toEqual([
      'no-match',
      'match',
      'match',
      'no-match',
    ])
  })

  it('takes the chosen sectors only, and never ground without an aspect', () => {
    const north: TerrainFilter = { sectors: ['N', 'NE'] }
    const match = (aspect: number) => matchTerrain(north, 2000, 30, aspect)
    expect([0, 45, 350].map(match)).toEqual(['match', 'match', 'match'])
    expect([90, 180, 315, Number.NaN].map(match)).toEqual(Array(4).fill('no-match'))
    expect(matchTerrain({ sectors: ASPECTS }, 2000, 3, Number.NaN)).toBe('no-match')
  })

  it('needs every condition at once', () => {
    const filter: TerrainFilter = {
      sectors: ['N'],
      slopeMin: 30,
      slopeMax: 35,
      elevationMin: 2200,
    }
    expect(matchTerrain(filter, 2300, 32, 0)).toBe('match')
    expect(matchTerrain(filter, 2100, 32, 0)).toBe('no-match')
    expect(matchTerrain(filter, 2300, 36, 0)).toBe('no-match')
    expect(matchTerrain(filter, 2300, 32, 180)).toBe('no-match')
  })

  it('tells no data from no match, whatever the filter', () => {
    for (const filter of [anything, DEFAULT_TERRAIN_FILTER]) {
      expect(matchTerrain(filter, Number.NaN, 35, 0)).toBe('no-data')
      expect(matchTerrain(filter, 2000, Number.NaN, Number.NaN)).toBe('no-data')
    }
  })
})

describe('matchTerrain on flat ground', () => {
  const flat: TerrainFilter = { sectors: [], slopeMax: 5 }

  it('marks a flat place and not a 20 degree slope', () => {
    expect(matchTerrain(flat, 2000, 0, Number.NaN)).toBe('match')
    expect(matchTerrain(flat, 2000, 4.9, Number.NaN)).toBe('match')
    expect(matchTerrain(flat, 2000, 5, 180)).toBe('no-match')
    expect(matchTerrain(flat, 2000, 20, 180)).toBe('no-match')
  })

  it('never counts no data as flat', () => {
    expect(matchTerrain(flat, Number.NaN, 0, Number.NaN)).toBe('no-data')
    expect(matchTerrain(flat, 2000, Number.NaN, Number.NaN)).toBe('no-data')
    expect(matchTerrain(flat, Number.NaN, Number.NaN, Number.NaN)).toBe('no-data')
  })
})
