import { describe, expect, it } from 'vitest'
import {
  buildDate,
  buildUrl,
  extractArgs,
  extractManifest,
  PROTOMAPS_BUILD,
  regionPolygon,
} from './extract'
import { REGIONS } from './regions'

describe('regionPolygon', () => {
  it('is a MultiPolygon with one closed ring per region, in the order given', () => {
    const polygon = regionPolygon(['pyrenees', 'alps'])
    expect(polygon.type).toBe('MultiPolygon')
    expect(polygon.coordinates).toHaveLength(2)
    for (const [ring] of polygon.coordinates) {
      expect(ring).toHaveLength(5)
      expect(ring?.[0]).toEqual(ring?.[4])
    }
  })

  it('covers the box of the region, longitude first', () => {
    const [[ring]] = regionPolygon(['pyrenees']).coordinates as [number[][][]]
    const { west, south, east, north } = REGIONS.pyrenees.bbox
    expect(ring).toEqual([
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ])
  })

  it('winds the rings counter-clockwise, as RFC 7946 asks', () => {
    for (const [ring] of regionPolygon(['pyrenees', 'alps']).coordinates) {
      let area = 0
      const pts = ring as [number, number][]
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, y1] = pts[i] as [number, number]
        const [x2, y2] = pts[i + 1] as [number, number]
        area += x1 * y2 - x2 * y1
      }
      expect(area).toBeGreaterThan(0)
    }
  })

  it('refuses an empty list', () => {
    expect(() => regionPolygon([])).toThrow(/at least one region/i)
  })
})

describe('build name', () => {
  it('pins a Protomaps daily build and builds its URL', () => {
    expect(PROTOMAPS_BUILD).toMatch(/^\d{8}$/)
    expect(buildUrl('20261218')).toBe('https://build.protomaps.com/20261218.pmtiles')
  })

  it('reads the date out of the build name', () => {
    expect(buildDate('20261218')).toBe('2026-12-18')
  })

  it('refuses a name that is not a daily build', () => {
    expect(() => buildUrl('latest')).toThrow(/YYYYMMDD/)
    expect(() => buildUrl('../x')).toThrow(/YYYYMMDD/)
    expect(() => buildDate('2026-12-18')).toThrow(/YYYYMMDD/)
  })
})

describe('extractArgs', () => {
  const args = extractArgs({
    source: 'https://build.protomaps.com/20261218.pmtiles',
    output: 'C:\\data\\basemap.pmtiles',
    regionPath: 'C:\\data\\regions.geojson',
  })

  it('extracts from the pinned build with the region file, up to z14', () => {
    expect(args.slice(0, 3)).toEqual([
      'extract',
      'https://build.protomaps.com/20261218.pmtiles',
      'C:\\data\\basemap.pmtiles',
    ])
    expect(args).toContain('--region=C:\\data\\regions.geojson')
    expect(args).toContain('--maxzoom=14')
  })

  it('does not hotlink anything else', () => {
    expect(args.filter((a) => a.startsWith('http'))).toHaveLength(1)
  })
})

describe('extractManifest', () => {
  const manifest = extractManifest({
    build: '20261218',
    regions: ['pyrenees'],
    file: 'basemap.pmtiles',
    bytes: 1234,
    sha256: 'ab'.repeat(32),
    builtAt: '2026-12-19T10:00:00.000Z',
    tools: { pmtiles: '1.31.2', node: 'v24.14.0' },
  })

  it('says where the archive came from, what it holds and with which tools', () => {
    expect(manifest).toEqual({
      version: 1,
      file: 'basemap.pmtiles',
      bytes: 1234,
      sha256: 'ab'.repeat(32),
      builtAt: '2026-12-19T10:00:00.000Z',
      source: {
        name: 'Protomaps daily build',
        build: '20261218',
        buildDate: '2026-12-18',
        url: 'https://build.protomaps.com/20261218.pmtiles',
      },
      regions: ['pyrenees'],
      layers: ['places', 'roads', 'water'],
      maxzoom: 14,
      tools: { pmtiles: '1.31.2', node: 'v24.14.0' },
    })
  })

  it('round-trips through JSON', () => {
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest)
  })
})
