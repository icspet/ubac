import { describe, expect, it } from 'vitest'
import { DEFAULT_TERRAIN_FILTER, type TerrainFilter } from '../slope/filter'
import { stepFilter } from '../slope/filter-controls'
import { lngLatToTilePixel, READOUT_ZOOM } from '../slope/point'
import {
  filterQuery,
  formatCoordinates,
  pointHash,
  readFilter,
  readLinkedPoint,
  readView,
  roundPoint,
  shareLink,
  viewAddress,
} from './address'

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

describe('marked point in the link (spec 010, FR-008)', () => {
  const ANETO = { lat: 42.6314, lng: 0.6563 }
  const HASH = '#12/42.63/0.65'

  it('writes it with 5 decimals after the view, and takes it away without one', () => {
    const marked = viewAddress(`https://x.test/?q=1${HASH}`, 'slope', FILTER, ANETO)
    expect(marked).toBe(`https://x.test/?view=slope&point=42.63140,0.65630&q=1${HASH}`)
    expect(viewAddress(marked, 'slope', FILTER)).toBe(`https://x.test/?view=slope&q=1${HASH}`)
  })

  it('goes with a link to share, in place of the one in the address', () => {
    const was = `https://x.test/?point=1,2&utm_source=chat${HASH}`
    expect(shareLink(was, 'relief', FILTER, ANETO)).toBe(
      `https://x.test/?view=relief&point=42.63140,0.65630${HASH}`,
    )
    expect(shareLink(was, 'relief', FILTER)).toBe(`https://x.test/?view=relief${HASH}`)
  })

  it('reads back what it writes, the comma encoded or not', () => {
    expect(readLinkedPoint('?point=42.63140,0.65630')).toEqual(ANETO)
    expect(readLinkedPoint('?view=slope&point=42.63140%2C0.65630')).toEqual(ANETO)
    expect(readLinkedPoint('?point=-33.5,-70')).toEqual({ lat: -33.5, lng: -70 })
  })

  it.each([
    '',
    '?view=slope',
    '?point=',
    '?point=aneto',
    '?point=42.6',
    '?point=42.6,',
    '?point=,0.6',
    '?point=42.6,0.6,3',
    '?point=42.6%200.6',
    '?point=1e1,0',
    '?point=0x10,0',
    '?point=NaN,0',
    '?point=85.06,0',
    '?point=-86,0',
    '?point=0,180.5',
    '?point=0,-181',
  ])('ignores %j', (query) => {
    expect(readLinkedPoint(query)).toBeNull()
  })

  it('pins a tap where its link reads it, on the same pixel of the elevation data', () => {
    // Just west of the border between two pixels of the Aneto's z13 tile, which 5 decimals cross.
    const edge = ((4110 + 271 / 512) / 2 ** READOUT_ZOOM) * 360 - 180
    const rounded = Number(edge.toFixed(5))
    const tapped = { lat: 42.6314, lng: rounded > edge ? edge - 1e-7 : edge + 1e-7 }
    const pixel = ({ lng, lat }: typeof tapped) => lngLatToTilePixel(lng, lat, READOUT_ZOOM)
    const pinned = roundPoint(tapped)
    const link = viewAddress('https://x.test/', 'relief', FILTER, pinned)
    expect(pixel(pinned)).not.toEqual(pixel(tapped))
    expect(readLinkedPoint(new URL(link).search)).toEqual(pinned)
    expect(roundPoint(pinned)).toEqual(pinned)
  })

  it('says latitude then longitude, wrapped to one world and with no minus zero', () => {
    expect(formatCoordinates(ANETO)).toBe('42.63140, 0.65630')
    expect(formatCoordinates({ lat: -0.000001, lng: 360.5 })).toBe('0.00000, 0.50000')
    expect(formatCoordinates({ lat: 10, lng: -190 })).toBe('10.00000, 170.00000')
    expect(formatCoordinates({ lat: 10, lng: 180 })).toBe('10.00000, -180.00000')
  })

  it('opens a link that says no place on the point, flat and north up', () => {
    expect(pointHash(ANETO)).toBe('#12/42.6314/0.6563/0/0')
  })
})
