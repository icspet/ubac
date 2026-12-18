import { SLOPE_BASE_ZOOM, SLOPE_PYRAMID_ZOOM, SLOPE_REGION_ZOOM } from '@ubac/map-engine/slope'
import { describe, expect, it } from 'vitest'
import {
  type Archive,
  archivesOf,
  BASE_ZOOM,
  type Bbox,
  baseTilesOf,
  boxesOfArchive,
  PYRAMID_ZOOM,
  REGION_ZOOM,
  REGIONS,
  ringOf,
  snapToZp,
  tileBbox,
  tileIntersects,
  tileRange,
  tileXOfLon,
  tileYOfLat,
} from './regions'

const names = (bbox: Bbox) => archivesOf(bbox).map((a) => a.name)

describe('regions', () => {
  it('maps the Pyrenees box to two z6 archives, with Aneto in 6-32-23', () => {
    expect(names(REGIONS.pyrenees.bbox)).toEqual(['6-31-23', '6-32-23'])
    // Aneto, 42.63 N 0.65 E, is z13 4110/3021 and lives in the z6 archive 6-32-23.
    expect(4110 >> 7).toBe(32)
    expect(3021 >> 7).toBe(23)
  })

  it('maps the Alps box to six z6 archives, 6-33-22 among them', () => {
    const alps = names(REGIONS.alps.bbox)
    expect(alps).toHaveLength(6)
    expect(alps).toContain('6-33-22')
    expect(alps[0]).toBe('6-32-22')
  })

  it('counts about 3 500 z13 tiles in the Pyrenees box, the estimate of T014', () => {
    const r = tileRange(REGIONS.pyrenees.bbox, 13)
    const count = (r.maxX - r.minX + 1) * (r.maxY - r.minY + 1)
    expect(count).toBeGreaterThan(3400)
    expect(count).toBeLessThan(3600)
  })

  it('does not take a tile that only touches the box', () => {
    const tile = tileBbox(13, 4110, 3020)
    expect(tileRange(tile, 13)).toEqual({ minX: 4110, maxX: 4110, minY: 3020, maxY: 3020 })
    expect(tileIntersects(13, 4111, 3020, tile)).toBe(false)
    expect(tileIntersects(13, 4110, 3021, tile)).toBe(false)
    expect(tileIntersects(13, 4110, 3020, tile)).toBe(true)
  })

  it('lists the z13 tiles of a block that are inside the box, in reading order', () => {
    const box = {
      ...tileBbox(13, 4110, 3020),
      east: tileBbox(13, 4111, 3020).east,
      south: tileBbox(13, 4110, 3021).south,
    }
    const tiles = baseTilesOf({ z: 8, x: 128, y: 94 }, [box])
    expect(tiles.map((t) => `${t.x},${t.y}`)).toEqual([
      '4110,3020',
      '4111,3020',
      '4110,3021',
      '4111,3021',
    ])
    expect(baseTilesOf({ z: 8, x: 129, y: 94 }, [box])).toEqual([])
  })

  it('gives an archive the boxes of every region that overlaps it', () => {
    // 6-32-23 holds the east Pyrenees and the west edge of the Alps: one output file, two boxes.
    const shared = archivesOf(REGIONS.pyrenees.bbox).find((a) => a.name === '6-32-23')
    expect(shared).toBeDefined()
    expect(boxesOfArchive(shared as Archive, REGIONS)).toEqual([
      snapToZp(REGIONS.pyrenees.bbox),
      snapToZp(REGIONS.alps.bbox),
    ])
    const alone = archivesOf(REGIONS.pyrenees.bbox).find((a) => a.name === '6-31-23')
    expect(boxesOfArchive(alone as Archive, REGIONS)).toEqual([snapToZp(REGIONS.pyrenees.bbox)])
  })

  it('joins the tiles of two boxes without repeating any', () => {
    const a = tileBbox(13, 4110, 3020)
    const b = { ...tileBbox(13, 4111, 3020), south: tileBbox(13, 4111, 3021).south }
    const tiles = baseTilesOf({ z: 8, x: 128, y: 94 }, [a, b, a])
    expect(tiles.map((t) => `${t.x},${t.y}`)).toEqual(['4110,3020', '4111,3020', '4111,3021'])
  })

  it('snaps a box outward to the z8 grid', () => {
    for (const { bbox } of Object.values(REGIONS)) {
      const snapped = snapToZp(bbox)
      expect(snapped.west).toBeLessThanOrEqual(bbox.west)
      expect(snapped.east).toBeGreaterThanOrEqual(bbox.east)
      expect(snapped.south).toBeLessThanOrEqual(bbox.south)
      expect(snapped.north).toBeGreaterThanOrEqual(bbox.north)
      for (const x of [
        tileXOfLon(snapped.west, PYRAMID_ZOOM),
        tileXOfLon(snapped.east, PYRAMID_ZOOM),
      ])
        expect(Math.abs(x - Math.round(x))).toBeLessThan(1e-9)
      for (const y of [
        tileYOfLat(snapped.north, PYRAMID_ZOOM),
        tileYOfLat(snapped.south, PYRAMID_ZOOM),
      ])
        expect(Math.abs(y - Math.round(y))).toBeLessThan(1e-9)
      expect(snapToZp(snapped)).toEqual(snapped)
    }
  })

  it('builds every z8 tile whole or not at all: all 1024 z13 descendants, or none', () => {
    let total = 0
    for (const { bbox } of Object.values(REGIONS)) {
      for (const archive of archivesOf(bbox)) {
        const boxes = boxesOfArchive(archive, REGIONS)
        for (let by = 0; by < 4; by++) {
          for (let bx = 0; bx < 4; bx++) {
            const block = { z: PYRAMID_ZOOM, x: archive.x * 4 + bx, y: archive.y * 4 + by }
            const n = baseTilesOf(block, boxes).length
            expect([0, 1024], `${archive.name} block ${block.x}/${block.y}`).toContain(n)
            total += n
          }
        }
      }
    }
    // Pyrenees and Alps together, the shared archive counted once per region that reaches it.
    expect(total).toBeGreaterThan(60_000)
  })

  it('adds the side neighbours to a set of tiles, once each', () => {
    const one = [{ z: 13, x: 100, y: 100 }]
    expect(ringOf(one)).toHaveLength(5)
    const two = [
      { z: 13, x: 100, y: 100 },
      { z: 13, x: 101, y: 100 },
      { z: 13, x: 100, y: 101 },
      { z: 13, x: 101, y: 101 },
    ]
    expect(ringOf(two)).toHaveLength(12)
  })

  it('leaves out a neighbour past the north or south edge of the world', () => {
    expect(ringOf([{ z: 13, x: 5, y: 0 }])).toHaveLength(4)
  })
})

describe('zooms shared with the client', () => {
  // The client reads these from map-engine; the build keeps its own copy so that editing the
  // client file does not change the build's code hash. They must stay equal.
  it('match the slope source of map-engine', () => {
    expect(PYRAMID_ZOOM).toBe(SLOPE_PYRAMID_ZOOM)
    expect(BASE_ZOOM).toBe(SLOPE_BASE_ZOOM)
    expect(REGION_ZOOM).toBe(SLOPE_REGION_ZOOM)
  })
})
