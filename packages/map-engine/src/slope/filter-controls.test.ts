import { describe, expect, it } from 'vitest'
import { DEFAULT_TERRAIN_FILTER, FLAT_SLOPE, isFlatOnly, type TerrainFilter } from './filter'
import {
  elevationText,
  type FilterTiles,
  filterMinZoom,
  filterStatus,
  formatAspect,
  isFlatPreset,
  slopeText,
  stepFilter,
  toggleFlat,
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

  it('says why the flat filter matches nothing once an aspect is chosen', () => {
    const north: TerrainFilter = { sectors: ['N'], slopeMax: 5 }
    const nothing = { tiles: tiles({ unmatched: 4 }) }
    expect(filterStatus(nothing, false, north)).toEqual(['Flat ground has no aspect'])
    expect(filterStatus({ ...nothing, distant: true }, false, north)).toEqual([
      'Flat ground has no aspect',
      'Distant ground is not filtered',
    ])
    expect(filterStatus(nothing, false, { sectors: [], slopeMax: 5 })).toEqual([
      'Nothing in view matches this filter',
    ])
    expect(filterStatus(nothing, false, { sectors: ['N'], slopeMax: 20 })).toEqual([
      'Nothing in view matches this filter',
    ])
    expect(filterStatus({ tiles: tiles({ loading: 1 }) }, false, north)).toEqual(['Loading'])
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

describe('flat ground', () => {
  const flat: TerrainFilter = { sectors: [], slopeMax: 5 }
  const aspects: TerrainFilter = { sectors: ['N'], slopeMin: 35, elevationMin: 2200 }

  it('is under 5 degrees, a limit the buttons and a link can set', () => {
    expect(FLAT_SLOPE).toBe(5)
    expect(slopeText(flat)).toBe('under 5°')
    expect(walk(DEFAULT_TERRAIN_FILTER, 'slopeMin', -1)).toContain(FLAT_SLOPE)
  })

  it('takes the slope and drops the aspects, keeping the elevation', () => {
    expect(toggleFlat(aspects)).toEqual({ sectors: [], slopeMax: 5, elevationMin: 2200 })
  })

  it('goes back to the default slope range on a second press', () => {
    expect(toggleFlat(toggleFlat(aspects))).toEqual({
      sectors: [],
      slopeMin: 30,
      slopeMax: 45,
      elevationMin: 2200,
    })
  })

  it('is pressed exactly when the filter is the flat range, however it was reached', () => {
    expect(isFlatPreset(flat)).toBe(true)
    expect(isFlatPreset({ ...flat, elevationMax: 2500 })).toBe(true)
    let stepped: TerrainFilter = { sectors: [], slopeMax: 25 }
    stepped = stepFilter(stepped, 'slopeMax', -1) as TerrainFilter
    stepped = stepFilter(stepped, 'slopeMax', -1) as TerrainFilter
    expect(isFlatPreset(stepped)).toBe(true)
    expect(isFlatPreset({ ...flat, sectors: ['N'] })).toBe(false)
    expect(isFlatPreset({ sectors: [], slopeMax: 20 })).toBe(false)
    expect(isFlatPreset({ sectors: [] })).toBe(false)
    expect(isFlatPreset(DEFAULT_TERRAIN_FILTER)).toBe(false)
  })

  it('marks flat ground only when the maximum is at most 5, whatever the rest', () => {
    expect(isFlatOnly(flat)).toBe(true)
    expect(isFlatOnly({ sectors: ['S'], slopeMax: 5, elevationMin: 2000 })).toBe(true)
    expect(isFlatOnly({ sectors: [], slopeMax: 20 })).toBe(false)
    expect(isFlatOnly({ sectors: [] })).toBe(false)
    expect(isFlatOnly({ sectors: [], slopeMin: 5 })).toBe(false)
  })
})

describe('filterStatus from far out', () => {
  const tiles = { loading: 0, noData: 0, failed: 0, matched: 1, unmatched: 0 }
  const said = (slopeMin?: number, slopeMax?: number) =>
    filterStatus({ tiles, estimate: true }, false, { sectors: [], slopeMin, slopeMax })

  it('says it is an estimate, and which way it errs', () => {
    expect(said(30, 45)).toEqual([
      'From far out this is an estimate. Ground mixed with steeper ground is not marked.',
    ])
    expect(said(45)).toEqual(['From far out this is an estimate.'])
    expect(said(50)).toEqual(['From far out this is an estimate. Any ground from 45° counts.'])
  })

  it('says some matching ground is missing under a minimum below 30', () => {
    expect(said(20)).toEqual(['From far out this is an estimate. Some matching ground is missing.'])
    expect(said(20, 35)).toEqual([
      'From far out this is an estimate. Ground mixed with steeper ground is not marked.',
    ])
  })

  it('claims no search with no result from an estimate', () => {
    const view = { tiles: { ...tiles, matched: 0, unmatched: 4 }, estimate: true }
    expect(filterStatus(view, false, { sectors: [], slopeMin: 45 })).toEqual([
      'Nothing is marked in view',
      'From far out this is an estimate.',
    ])
  })

  it('is painted from zoom 10, and from 13 under a maximum below 30', () => {
    for (const slopeMax of [undefined, 30, 35, 45]) {
      expect(filterMinZoom({ sectors: [], slopeMax })).toBe(10)
    }
    for (const slopeMax of [5, 20, 25]) {
      expect(filterMinZoom({ sectors: [], slopeMax })).toBe(13)
    }
  })
})
