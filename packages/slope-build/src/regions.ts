import { neighbourTile, type TileId } from '@ubac/map-engine/slope'

/** Zoom of the tile that names a Mapterhorn archive (`6-X-Y.pmtiles`) and our output archive. */
export const REGION_ZOOM = 6
/** Zoom where the slope is computed (T011). */
export const BASE_ZOOM = 13
/** Lowest zoom of the class pyramid (Zp, proposal of T024; T026 can change it). */
export const PYRAMID_ZOOM = 8
export const TILE_SIZE = 512

export interface Bbox {
  west: number
  south: number
  east: number
  north: number
}

/**
 * Boxes of the two first regions, those T014 measured. They limit which z13 tiles are built: a
 * tile is built when it overlaps the box. Plain boxes, with no relief filter (see the README).
 */
export const REGIONS = {
  pyrenees: { bbox: { west: -2.0, south: 42.2, east: 3.4, north: 43.1 } },
  alps: { bbox: { west: 5.5, south: 43.8, east: 15.5, north: 48.0 } },
} as const satisfies Record<string, { bbox: Bbox }>

export type RegionName = keyof typeof REGIONS

export interface Archive {
  x: number
  y: number
  /** Mapterhorn's name, `6-X-Y`. */
  name: string
}

/** Fractional tile column of a longitude. */
export const tileXOfLon = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z

/** Fractional tile row of a latitude (Web Mercator). */
export function tileYOfLat(lat: number, z: number): number {
  const rad = (lat * Math.PI) / 180
  return ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * 2 ** z
}

const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180
const latOf = (y: number, z: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

export function tileBbox(z: number, x: number, y: number): Bbox {
  return { west: lonOf(x, z), east: lonOf(x + 1, z), north: latOf(y, z), south: latOf(y + 1, z) }
}

/** Float noise from the longitude and latitude round trip; smaller than a millimetre at z13. */
const EPS = 1e-9

/** Inclusive tile range of the tiles that overlap the box; a tile that only touches it is out. */
export function tileRange(bbox: Bbox, z: number) {
  const last = 2 ** z - 1
  const clamp = (v: number) => Math.min(last, Math.max(0, v))
  const minX = Math.floor(tileXOfLon(bbox.west, z) + EPS)
  const minY = Math.floor(tileYOfLat(bbox.north, z) + EPS)
  return {
    minX: clamp(minX),
    maxX: clamp(Math.max(minX, Math.ceil(tileXOfLon(bbox.east, z) - EPS) - 1)),
    minY: clamp(minY),
    maxY: clamp(Math.max(minY, Math.ceil(tileYOfLat(bbox.south, z) - EPS) - 1)),
  }
}

export function tileIntersects(z: number, x: number, y: number, bbox: Bbox): boolean {
  const t = tileBbox(z, x, y)
  return t.west < bbox.east && t.east > bbox.west && t.south < bbox.north && t.north > bbox.south
}

export const archiveName = (x: number, y: number) => `${REGION_ZOOM}-${x}-${y}`
export const outputFile = (archive: Archive) => `slope-${archive.name}.pmtiles`

/** The z6 archives that overlap a box, west to east then north to south. */
export function archivesOf(bbox: Bbox): Archive[] {
  const r = tileRange(bbox, REGION_ZOOM)
  const out: Archive[] = []
  for (let x = r.minX; x <= r.maxX; x++) {
    for (let y = r.minY; y <= r.maxY; y++) out.push({ x, y, name: archiveName(x, y) })
  }
  return out
}

export const tileIntersectsAny = (z: number, x: number, y: number, boxes: readonly Bbox[]) =>
  boxes.some((box) => tileIntersects(z, x, y, box))

/**
 * A box widened outward to whole tiles of `zoom` (default: the pyramid zoom Zp). Every tile of
 * that zoom is then wholly inside or wholly outside the build area, so no pyramid parent has a
 * child outside the area that would be painted as "under 30 degrees" when it is real terrain.
 */
export function snapToZp(bbox: Bbox, zoom: number = PYRAMID_ZOOM): Bbox {
  const r = tileRange(bbox, zoom)
  const nw = tileBbox(zoom, r.minX, r.minY)
  const se = tileBbox(zoom, r.maxX, r.maxY)
  return { west: nw.west, north: nw.north, east: se.east, south: se.south }
}

/**
 * The boxes of every region whose archives include this one, snapped to the z8 grid. A z6
 * archive can serve two regions (6-32-23 holds the east Pyrenees and the west edge of the Alps),
 * and its output file is one, so it is always built from all of them. `snapZoom` is for tests.
 */
export function boxesOfArchive(
  archive: Archive,
  regions: Record<string, { bbox: Bbox }>,
  snapZoom: number = PYRAMID_ZOOM,
): Bbox[] {
  return Object.values(regions)
    .filter((r) => archivesOf(r.bbox).some((a) => a.name === archive.name))
    .map((r) => snapToZp(r.bbox, snapZoom))
}

/** The z13 tiles under a tile (of zoom 13 or less) that overlap any box, in reading order. */
export function baseTilesOf(block: TileId, boxes: readonly Bbox[]): TileId[] {
  const size = 2 ** (BASE_ZOOM - block.z)
  const found = new Map<number, TileId>()
  for (const box of boxes) {
    const range = tileRange(box, BASE_ZOOM)
    const x1 = Math.min(range.maxX, (block.x + 1) * size - 1)
    const y1 = Math.min(range.maxY, (block.y + 1) * size - 1)
    for (let y = Math.max(range.minY, block.y * size); y <= y1; y++) {
      for (let x = Math.max(range.minX, block.x * size); x <= x1; x++) {
        if (tileIntersects(BASE_ZOOM, x, y, box)) {
          found.set(y * 2 ** BASE_ZOOM + x, { z: BASE_ZOOM, x, y })
        }
      }
    }
  }
  return [...found.entries()].sort((a, b) => a[0] - b[0]).map(([, tile]) => tile)
}
/** The tiles and their side neighbours, once each (the four the class computation reads). */
export function ringOf(tiles: readonly TileId[]): TileId[] {
  const seen = new Map<string, TileId>()
  for (const tile of tiles) {
    for (const [dx, dy] of [
      [0, 0],
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ] as const) {
      const t = dx === 0 && dy === 0 ? tile : neighbourTile(tile, dx, dy)
      if (t) seen.set(`${t.z}/${t.x}/${t.y}`, t)
    }
  }
  return [...seen.values()]
}
