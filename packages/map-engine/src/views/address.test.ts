import { describe, expect, it } from 'vitest'
import { DEFAULT_TERRAIN_FILTER, type TerrainFilter } from '../slope/filter'
import { stepFilter } from '../slope/filter-controls'
import { filterQuery, readFilter, readView, shareLink, viewAddress } from './address'

const FILTER: TerrainFilter = {
  sectors: ['N', 'NE'],
  slopeMin: 30,
  slopeMax: 45,
  elevationMin: 2200,
}

describe('filter in the query', () => {
  it('writes it short and readable', () => {
    expect(filterQuery(FILTER)).toBe('slope=30-45&aspect=N,NE&elevation=2200-')
    expect(filterQuery(DEFAULT_TERRAIN_FILTER)).toBe('slope=30-45')
    expect(filterQuery({ sectors: [] })).toBe('slope=any')
  })

  it('round-trips every filter the controls can reach', () => {
    const limits = ['slopeMin', 'slopeMax', 'elevationMin', 'elevationMax'] as const
    let filter: TerrainFilter = { sectors: ['S', 'NW'] }
    let seen = 0
    // A walk up and down every limit, one press at a time, as the panel does.
    for (let i = 0; i < 2000; i++) {
      const next = stepFilter(filter, limits[(i * 7) % 4] ?? 'slopeMin', i % 97 < 60 ? 1 : -1)
      if (!next) continue
      filter = next
      seen++
      expect(filterQuery(readFilter(filterQuery(filter)))).toBe(filterQuery(filter))
      expect(readFilter(filterQuery(filter))).toEqual(filter)
    }
    expect(seen).toBeGreaterThan(500)
  })

  it('reads a comma escaped by a chat app', () => {
    expect(readFilter('aspect=N%2CNE').sectors).toEqual(['N', 'NE'])
  })

  it('takes the default for a part that is missing', () => {
    expect(readFilter('')).toEqual(DEFAULT_TERRAIN_FILTER)
    expect(readFilter('view=filter&aspect=S')).toEqual({
      ...DEFAULT_TERRAIN_FILTER,
      sectors: ['S'],
    })
  })

  it.each([
    'slope=30',
    'slope=31-45',
    'slope=45-30',
    'slope=30-30',
    'slope=30-50',
    'slope=-',
    'slope=abc',
    'slope=30-45-50',
    'slope=1e1-45',
  ])('takes the default slope for %s and keeps the rest', (bad) => {
    expect(readFilter(`${bad}&aspect=E`)).toEqual({ ...DEFAULT_TERRAIN_FILTER, sectors: ['E'] })
  })

  it.each([
    'elevation=2250-',
    'elevation=3000-2000',
    'elevation=0-',
    'elevation=-9000',
    'elevation=high',
    'elevation=',
  ])('leaves elevation open for %s', (bad) => {
    expect(readFilter(`${bad}&slope=35-`)).toEqual({ sectors: [], slopeMin: 35 })
  })

  it.each(['aspect=N,X', 'aspect=n', 'aspect=,', 'aspect=NNE'])(
    'keeps all aspects for %s',
    (bad) => {
      expect(readFilter(bad)).toEqual(DEFAULT_TERRAIN_FILTER)
    },
  )

  it('puts the aspects in compass order, once each', () => {
    expect(readFilter('aspect=NE,N,NE').sectors).toEqual(['N', 'NE'])
  })
})

describe('view in the query', () => {
  it('is null when the address says nothing of it', () => {
    expect(readView('')).toBeNull()
    expect(readView('?utm=x&slope=30-45')).toBeNull()
  })

  it('reads each view, and Relief for an unknown one', () => {
    expect(readView('?view=slope')).toBe('slope')
    expect(readView('?view=filter&slope=30-45')).toBe('filter')
    expect(readView('?view=snow')).toBe('relief')
    expect(readView('?view=')).toBe('relief')
  })
})

describe('address of a view', () => {
  const HASH = '#14/42.63/0.65/-18/62'

  it('adds the view and, in the filter view, its settings, before the untouched hash', () => {
    expect(viewAddress(`https://x.test/${HASH}`, 'filter', FILTER)).toBe(
      `https://x.test/?view=filter&slope=30-45&aspect=N,NE&elevation=2200-${HASH}`,
    )
    expect(viewAddress(`https://x.test/app${HASH}`, 'slope', FILTER)).toBe(
      `https://x.test/app?view=slope${HASH}`,
    )
  })

  it('replaces what was there and keeps parameters that are not ours as they are', () => {
    const was = 'https://x.test/?q=a%20b&view=filter&slope=35-&aspect=S&elevation=-900&flag'
    expect(viewAddress(was, 'relief', FILTER)).toBe('https://x.test/?view=relief&q=a%20b&flag')
  })

  it('needs no hash', () => {
    expect(viewAddress('https://x.test/', 'elevation', FILTER)).toBe(
      'https://x.test/?view=elevation',
    )
  })
})

describe('link to share', () => {
  it('carries our parameters and the map hash, and nothing else of the query', () => {
    const was = 'https://x.test/app?fbclid=abc&view=slope&utm_source=chat#14/42.63/0.65'
    expect(shareLink(was, 'filter', FILTER)).toBe(
      'https://x.test/app?view=filter&slope=30-45&aspect=N,NE&elevation=2200-#14/42.63/0.65',
    )
    expect(shareLink('https://x.test/?q=1', 'relief', FILTER)).toBe('https://x.test/?view=relief')
  })
})
