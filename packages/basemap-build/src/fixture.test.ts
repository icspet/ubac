import { describe, expect, it } from 'vitest'
import { gzipTile, writePmtiles } from '../../slope-build/src/pmtiles-writer'
import {
  checkFixtureSize,
  FIXTURE_MAX_BYTES,
  PEAKS,
  RESORT,
  selectTiles,
  tileBboxOf,
  tileOf,
  wantedTiles,
} from './fixture'

describe('writing a fixture archive', () => {
  it('gives the same bytes on two runs from the same tiles', () => {
    const write = () =>
      writePmtiles(
        [
          { z: 10, x: 513, y: 757, data: gzipTile(Uint8Array.from([1, 2, 3, 4])) },
          { z: 12, x: 2054, y: 3029, data: gzipTile(Uint8Array.from([5, 6, 7])) },
        ],
        { tileType: 'mvt', tileCompression: 'gzip', metadata: { a: 1 } },
      )
    expect(Buffer.from(write()).equals(Buffer.from(write()))).toBe(true)
  })
})

describe('tileOf', () => {
  it('finds the tile that contains the point', () => {
    for (const peak of Object.values(PEAKS)) {
      for (const z of [5, 10, 12]) {
        const t = tileOf(peak.lat, peak.lon, z)
        const box = tileBboxOf(t)
        expect(box.west).toBeLessThanOrEqual(peak.lon)
        expect(box.east).toBeGreaterThan(peak.lon)
        expect(box.south).toBeLessThanOrEqual(peak.lat)
        expect(box.north).toBeGreaterThan(peak.lat)
      }
    }
  })
})

describe('wantedTiles', () => {
  const tiles = wantedTiles(['aneto', 'picaDEstats', 'dufourspitze'])
  const has = (z: number, x: number, y: number) =>
    tiles.some((t) => t.z === z && t.x === x && t.y === y)

  it('starts with the tile of each peak at z10 and z12, which are the ones the tests read', () => {
    for (const name of ['aneto', 'picaDEstats'] as const) {
      for (const z of [10, 12]) {
        const t = tileOf(PEAKS[name].lat, PEAKS[name].lon, z)
        expect(has(z, t.x, t.y), `${name} z${z}`).toBe(true)
      }
    }
    const d = tileOf(PEAKS.dufourspitze.lat, PEAKS.dufourspitze.lon, 10)
    expect(has(10, d.x, d.y)).toBe(true)
  })

  it('holds every parent of those tiles down to z0, so the view can zoom out', () => {
    const t = tileOf(PEAKS.aneto.lat, PEAKS.aneto.lon, 10)
    for (let z = 0; z < 10; z++) {
      const parent = { x: t.x >> (10 - z), y: t.y >> (10 - z) }
      expect(has(z, parent.x, parent.y), `z${z}`).toBe(true)
    }
  })

  it('lists no tile twice', () => {
    const keys = tiles.map((t) => `${t.z}/${t.x}/${t.y}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('puts the tiles around a peak after the peak tiles, nearest first', () => {
    const centre = tileOf(PEAKS.aneto.lat, PEAKS.aneto.lon, 12)
    const at = (x: number, y: number) =>
      tiles.findIndex((t) => t.z === 12 && t.x === x && t.y === y)
    expect(at(centre.x, centre.y)).toBeGreaterThan(-1)
    expect(at(centre.x, centre.y)).toBeLessThan(at(centre.x + 1, centre.y))
    expect(at(centre.x + 1, centre.y)).toBeLessThan(at(centre.x + 2, centre.y))
  })
})

describe('selectTiles', () => {
  const t = (n: number) => ({ z: 10, x: n, y: 0 })
  const sizes = new Map([
    [0, 100],
    [1, 100],
    [2, 100],
    [3, 100],
  ])
  const sizeOf = (tile: { x: number }) => sizes.get(tile.x) ?? 0

  it('keeps the tiles in order while they fit the budget', () => {
    expect(selectTiles([t(0), t(1), t(2), t(3)], sizeOf, 250).map((x) => x.x)).toEqual([0, 1])
  })

  it('skips a tile that does not fit and goes on with a smaller one', () => {
    const big = (tile: { x: number }) => (tile.x === 1 ? 1000 : 100)
    expect(selectTiles([t(0), t(1), t(2)], big, 250).map((x) => x.x)).toEqual([0, 2])
  })

  it('takes a missing tile (size 0) for free', () => {
    expect(selectTiles([t(9), t(0)], sizeOf, 100).map((x) => x.x)).toEqual([9, 0])
  })
})

describe('checkFixtureSize', () => {
  it('passes up to the limit and fails above it', () => {
    expect(FIXTURE_MAX_BYTES).toBe(500_000)
    expect(() => checkFixtureSize(new Uint8Array(FIXTURE_MAX_BYTES), 'x.pmtiles')).not.toThrow()
    expect(() => checkFixtureSize(new Uint8Array(FIXTURE_MAX_BYTES + 1), 'x.pmtiles')).toThrow(
      /x\.pmtiles.*500001.*500000/,
    )
  })
})

describe('wantedTiles with the ski resort', () => {
  const peaks = ['aneto', 'picaDEstats', 'dufourspitze'] as const
  const keys = (tiles: Array<{ z: number; x: number; y: number }>) =>
    tiles.map((t) => `${t.z}/${t.x}/${t.y}`)

  it('asks for the resort tiles at z13 and z14, where lifts, pistes and passes begin (T010, T011)', () => {
    const wanted = keys(wantedTiles(peaks, { resort: true }))
    for (const z of [13, 14]) {
      const t = tileOf(RESORT.lat, RESORT.lon, z)
      expect(wanted, `z${z}`).toContain(`${z}/${t.x}/${t.y}`)
    }
  })

  it('asks for none of them by default, so the basemap fixture does not carry them', () => {
    expect(keys(wantedTiles(peaks)).some((k) => k.startsWith('13/') || k.startsWith('14/'))).toBe(
      false,
    )
  })

  it('ranks the resort tiles before the rings of neighbours', () => {
    const wanted = keys(wantedTiles(peaks, { resort: true }))
    const t = tileOf(RESORT.lat, RESORT.lon, 14)
    const aneto = tileOf(PEAKS.aneto.lat, PEAKS.aneto.lon, 10)
    const neighbour = `10/${aneto.x + 1}/${aneto.y}`
    expect(wanted.indexOf(`14/${t.x}/${t.y}`)).toBeLessThan(wanted.indexOf(neighbour))
  })
})

