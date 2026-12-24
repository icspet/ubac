/** The lines of a basemap tile that a person on foot or on skis can be drawn along. */
import { readLayers } from '../mvt-read'
import { PATHS_ZOOM, TILE_UNITS } from './plane'

export interface PathTile {
  x: number
  y: number
  /** The vector tile, not gzipped. */
  data: ArrayBuffer
}

type Point = [number, number]

/**
 * Paths, tracks and small roads of the Protomaps `roads` layer. Large roads, rails, lifts,
 * ferries and via ferratas are left out.
 */
const followed = ({ kind, kind_detail }: Record<string, string>) =>
  kind === 'path' || kind === 'minor_road' || kind_detail === 'living_street'

/** The stretch of a segment inside the tile, or undefined (Liang-Barsky). */
function clip([ax, ay]: Point, [bx, by]: Point): [Point, Point] | undefined {
  const dx = bx - ax
  const dy = by - ay
  let from = 0
  let to = 1
  for (const [p, q] of [
    [-dx, ax],
    [dx, TILE_UNITS - ax],
    [-dy, ay],
    [dy, TILE_UNITS - ay],
  ] as const) {
    if (p === 0) {
      if (q < 0) return undefined
    } else if (p < 0) from = Math.max(from, q / p)
    else to = Math.min(to, q / p)
  }
  if (from >= to) return undefined
  // Whole units, so that the two tiles of a border give the same point.
  const at = (t: number): Point => [Math.round(ax + dx * t), Math.round(ay + dy * t)]
  return [at(from), at(to)]
}

/** The parts of a line inside the tile: a tile carries a little past its border. */
function inTile(line: Point[]): Point[][] {
  const parts: Point[][] = []
  let part: Point[] = []
  for (let i = 1; i < line.length; i++) {
    const inside = clip(line[i - 1] as Point, line[i] as Point)
    if (!inside) continue
    const [a, b] = inside
    const last = part.at(-1)
    if (!last || last[0] !== a[0] || last[1] !== a[1]) {
      part = [a]
      parts.push(part)
    }
    part.push(b)
  }
  return parts
}

/** The lines to follow of one tile, in the units of the whole grid (`plane.ts`). */
export function readRoads({ x, y, data }: PathTile): Point[][] {
  try {
    const roads = readLayers(new Uint8Array(data)).find((layer) => layer.name === 'roads')
    if (!roads) return []
    const scale = TILE_UNITS / roads.extent
    return roads.features
      .filter((feature) => followed(feature.tags))
      .flatMap((feature) => feature.geometry())
      .flatMap((line) => inTile(line.map(([px, py]) => [px * scale, py * scale])))
      .map((line) => line.map(([px, py]) => [x * TILE_UNITS + px, y * TILE_UNITS + py]))
  } catch (error) {
    const cause = error instanceof Error ? error.message : String(error)
    throw new Error(`Cannot read the paths of tile ${PATHS_ZOOM}/${x}/${y}: ${cause}`)
  }
}
