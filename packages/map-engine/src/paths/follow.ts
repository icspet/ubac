/** From tiles and two points on the map to the line between them that follows the paths. */
import { metresBetween } from '../track/line'
import type { TrackPosition } from '../track/track-layer'
import { buildNetwork, type Point } from './network'
import { lngLatOf, TILE_UNITS, toUnits } from './plane'
import { type PathTile, readRoads } from './roads'
import { findPath, type Leads, type Reach, type Route } from './route'

export type Followed =
  | { ok: true; line: TrackPosition[]; pathM: number; leads: Leads; nearer?: true }
  | Exclude<Route, { ok: true }>

/** Metres across one unit of the grid at a place. */
function unitMetres(at: TrackPosition): number {
  const [x, y] = toUnits(at)
  return metresBetween(lngLatOf([x, y]), lngLatOf([x + TILE_UNITS, y])) / TILE_UNITS
}

/** The tiles that hold the box of two points and `marginM` metres around it. */
export function tilesBetween(from: TrackPosition, to: TrackPosition, marginM: number) {
  const margin = marginM / unitMetres(from)
  const [ax, ay] = toUnits(from)
  const [bx, by] = toUnits(to)
  const tile = (units: number) => Math.floor(units / TILE_UNITS)
  const tiles: { x: number; y: number }[] = []
  for (let x = tile(Math.min(ax, bx) - margin); x <= tile(Math.max(ax, bx) + margin); x++) {
    for (let y = tile(Math.min(ay, by) - margin); y <= tile(Math.max(ay, by) + margin); y++) {
      tiles.push({ x, y })
    }
  }
  return tiles
}

export function followPaths(
  tiles: readonly PathTile[],
  from: TrackPosition,
  to: TrackPosition,
  reach?: Reach,
): Followed {
  // A flat plane in metres around the first point: at these distances the scale barely changes.
  const [x0, y0] = toUnits(from)
  const scale = unitMetres(from)
  const metres = ([x, y]: Point): Point => [(x - x0) * scale, (y - y0) * scale]
  const lines = tiles.flatMap(readRoads).map((line) => line.map(metres))
  const route = findPath(buildNetwork(lines), [0, 0], metres(toUnits(to)), reach)
  if (!route.ok) return route
  const along = route.points
    .slice(1, -1)
    .map(([x, y]) => lngLatOf([x0 + x / scale, y0 + y / scale]))
  const { points: _, ...rest } = route
  return { ...rest, line: [from, ...along, to] }
}
