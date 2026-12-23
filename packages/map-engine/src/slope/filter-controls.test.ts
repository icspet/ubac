import { describe, expect, it } from 'vitest'
import { DEFAULT_TERRAIN_FILTER, type TerrainFilter } from './filter'
import {
  elevationText,
  type FilterTiles,
  filterStatus,
  formatAspect,
  slopeText,
  stepFilter,
  toggleSector,
} from './filter-controls'

const none: TerrainFilter = { sectors: [] }
const walk = (
  filter: TerrainFilter,
  key: Parameters<typeof stepFilter>[1],
  by: 1 | -1,
): (number | undefined)[] => {
  const seen: (number | undefined)[] = []
  for (let next = stepFilter(filter, key, by); next; next = stepFilter(next, key, by)) {
    seen.push(next[key])
    if (seen.length > 100) break
  }
  return seen
}

describe('stepFilter', () => {
  it('walks the slope minimum over the fixed limits, never reaching the maximum', () => {
    expect(walk(DEFAULT_TERRAIN_FILTER, 'slopeMin', 1)).toEqual([35, 40])
    expect(walk(DEFAULT_TERRAIN_FILTER, 'slopeMin', -1)).toEqual([25, 20, 5, undefined])
    expect(walk(none, 'slopeMin', 1)).toEqual([5, 20, 25, 30, 35, 40, 45, 50])
  })

  it('opens the top one step above 45 degrees', () => {
    expect(walk(DEFAULT_TERRAIN_FILTER, 'slopeMax', 1)).toEqual([undefined])
    expect(walk(DEFAULT_TERRAIN_FILTER, 'slopeMax', -1)).toEqual([40, 35])
  })

  it('starts elevation at a mountain height and moves in 100 m steps', () => {
    const from = stepFilter(none, 'elevationMin', 1)
    expect(from?.elevationMin).toBe(2000)
    expect(stepFilter(from as TerrainFilter, 'elevationMin', 1)?.elevationMin).toBe(2100)
    expect(stepFilter(none, 'elevationMax', -1)?.elevationMax).toBe(3000)
  })

  it('keeps the elevation range in order', () => {
    const band = { sectors: [], elevationMin: 2000, elevationMax: 2100 }
    expect(stepFilter(band, 'elevationMin', 1)).toBeNull()
    expect(stepFilter(band, 'elevationMax', -1)).toBeNull()
    expect(stepFilter({ sectors: [], elevationMax: 1500 }, 'elevationMin', 1)?.elevationMin).toBe(
      1400,
    )
    expect(stepFilter({ sectors: [], elevationMin: 3500 }, 'elevationMax', 1)?.elevationMax).toBe(
      3600,
    )
  })

  it('goes back to no limit past either end', () => {
    expect(stepFilter({ sectors: [], elevationMin: 100 }, 'elevationMin', -1)?.elevationMin).toBe(
      undefined,
    )
    expect(stepFilter({ sectors: [], elevationMax: 4800 }, 'elevationMax', 1)?.elevationMax).toBe(
      undefined,
    )
  })
})

describe('the words of a filter', () => {
  it('lists sectors in compass order', () => {
    const one = toggleSector(none, 'NE')
    expect(toggleSector(one, 'N').sectors).toEqual(['N', 'NE'])
    expect(toggleSector(one, 'NE').sectors).toEqual([])
  })

  it('writes the ranges', () => {
    expect(slopeText(DEFAULT_TERRAIN_FILTER)).toBe('30–45°')
    expect(slopeText({ sectors: [], slopeMin: 45 })).toBe('45° and over')
    expect(slopeText({ sectors: [], slopeMax: 25 })).toBe('under 25°')
    expect(slopeText(none)).toBe('any slope')
    expect(elevationText({ sectors: [], elevationMin: 2200 })).toBe('from 2200 m')
    expect(elevationText({ sectors: [], elevationMax: 3000 })).toBe('under 3000 m')
    expect(elevationText({ sectors: [], elevationMin: 2000, elevationMax: 3000 })).toBe(
      '2000–3000 m',
    )
    expect(elevationText(none)).toBe('any elevation')
  })

  it('writes an aspect in letters and degrees, in the sector the filter puts it', () => {
    expect(formatAspect(44.6)).toBe('NE 45°')
    expect(formatAspect(22.4)).toBe('N 22°')
    expect(formatAspect(22.5)).toBe('NE 23°')
    expect(formatAspect(359.8)).toBe('N 0°')
    expect(formatAspect(Number.NaN)).toBe('None')
  })
})

describe('filterStatus', () => {
  const tiles = (counts: Partial<FilterTiles>): FilterTiles => ({
    loading: 0,
    noData: 0,
    failed: 0,
    matched: 0,
    unmatched: 0,
    ...counts,
  })

  it('says nothing without counts, or when something matches', () => {
    expect(filterStatus({}, false)).toEqual([])
    expect(filterStatus({ tiles: tiles({}) }, false)).toEqual([])
    expect(filterStatus({ tiles: tiles({ matched: 1, unmatched: 3 }) }, false)).toEqual([])
  })

  it('asks to zoom in before anything else', () => {
    expect(filterStatus({ tiles: tiles({ loading: 2 }) }, true)).toEqual([
      'Zoom in to see the filter',
    ])
    expect(filterStatus({}, true)).toEqual(['Zoom in to see the filter'])
  })

  it('keeps loading, no data, error and no match apart', () => {
    expect(filterStatus({ tiles: tiles({ loading: 1, unmatched: 3 }) }, false)).toEqual(['Loading'])
    expect(filterStatus({ tiles: tiles({ noData: 4 }) }, false)).toEqual(['No slope data here yet'])
    expect(filterStatus({ tiles: tiles({ failed: 1, unmatched: 3 }) }, false)).toEqual([
      'Part of the filter could not load',
    ])
    expect(filterStatus({ tiles: tiles({ unmatched: 4 }) }, false)).toEqual([
      'Nothing in view matches this filter',
    ])
  })

  it('does not call a view with missing data empty without saying so', () => {
    expect(filterStatus({ tiles: tiles({ noData: 1, unmatched: 3 }) }, false)).toEqual([
      'No slope data for part of the view',
      'Nothing in view matches this filter',
    ])
  })

  it('never says nothing matches of ground it does not paint', () => {
    expect(filterStatus({ tiles: tiles({ unmatched: 4 }), distant: true }, false)).toEqual([
      'Nothing nearby matches this filter',
      'Distant ground is not filtered',
    ])
    expect(filterStatus({ tiles: tiles({ matched: 1 }), distant: true }, false)).toEqual([
      'Distant ground is not filtered',
    ])
  })

  it('says only that it cannot be shown when it cannot', () => {
    expect(filterStatus({ unavailable: true, tiles: tiles({ unmatched: 4 }) }, false)).toEqual([
      'The filter cannot be shown on this device',
    ])
  })

  it('blames the network when the code did not arrive', () => {
    expect(filterStatus({ unavailable: true, notLoaded: true }, false)).toEqual([
      'The filter could not be loaded',
    ])
  })
})
