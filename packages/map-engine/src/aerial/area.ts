/** Which ground of a tile, or of a view, a service's area holds. Pure geometry in Web Mercator. */
import type { TileId } from '../slope/core'
import { viewSamplePoints } from '../slope/coverage'
import { AERIAL_SERVICES, type AerialService, type Area } from './services'

/** [x, y] with the world as a square of side 1. */
type Point = readonly [number, number]

const world = ([lng, lat]: Point): Point => [
  (lng + 180) / 360,
  (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2,
]

const projected = new WeakMap<Area, Point[][]>()
function ringsOf(area: Area): Point[][] {
  let rings = projected.get(area)
  if (!rings) {
    rings = area.map((ring) => ring.map(world))
    projected.set(area, rings)
  }
  return rings
}

/** Even-odd over every ring. */
function holds(rings: readonly (readonly Point[])[], [px, py]: Point): boolean {
  let inside = false
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i] as Point
      const [bx, by] = ring[j] as Point
      if (ay > py !== by > py && px < ax + ((py - ay) / (by - ay)) * (bx - ax)) inside = !inside
    }
  }
  return inside
}

const side = (a: Point, b: Point, p: Point) =>
  Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]))

const cross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)

/** Whether any edge of the rings cuts the shape or lies within it. */
function edgesMeet(rings: readonly (readonly Point[])[], shape: readonly Point[]): boolean {
  const xs = shape.map((p) => p[0])
  const ys = shape.map((p) => p[1])
  const [left, right] = [Math.min(...xs), Math.max(...xs)]
  const [top, bottom] = [Math.min(...ys), Math.max(...ys)]
  return rings.some((ring) =>
    ring.some((b, i) => {
      const a = ring[i === 0 ? ring.length - 1 : i - 1] as Point
      // Most of a long border is nowhere near.
      if (Math.max(a[0], b[0]) < left || Math.min(a[0], b[0]) > right) return false
      if (Math.max(a[1], b[1]) < top || Math.min(a[1], b[1]) > bottom) return false
      return (
        holds([shape], b) ||
        shape.some((d, j) => cross(a, b, shape[j === 0 ? shape.length - 1 : j - 1] as Point, d))
      )
    }),
  )
}

/** `inside`: the service has all of the tile. `border`: some of it, so its tile has to be cut. */
export function coverageOf(area: Area, { z, x, y }: TileId): 'inside' | 'outside' | 'border' {
  const size = 1 / 2 ** z
  const [left, top] = [x * size, y * size]
  const square: Point[] = [
    [left, top],
    [left + size, top],
    [left + size, top + size],
    [left, top + size],
  ]
  const rings = ringsOf(area)
  if (edgesMeet(rings, square)) return 'border'
  return holds(rings, [left + size / 2, top + size / 2]) ? 'inside' : 'outside'
}

/** The rings in the pixels of a tile of `size` px, each as x, y, x, y. */
export function tileRings(area: Area, { z, x, y }: TileId, size: number): number[][] {
  const n = 2 ** z
  return ringsOf(area).map((ring) =>
    ring.flatMap(([px, py]) => [(px * n - x) * size, (py * n - y) * size]),
  )
}

/** The services with ground in a view, whose outline is given as [lng, lat] points in order. */
export function servicesIn(footprint: readonly Point[]): AerialService[] {
  const shape = footprint.map(world)
  return AERIAL_SERVICES.filter(({ area }) => {
    const rings = ringsOf(area)
    // A view wholly inside the area meets no edge.
    return edgesMeet(rings, shape) || holds(rings, shape[0] as Point)
  })
}

/** The screen points round the ground in view, in order (see `viewSamplePoints`). */
export function viewFootprint(
  width: number,
  height: number,
  pitch: number,
  fov: number,
): [number, number][] {
  const points = viewSamplePoints(width, height, pitch, fov)
  // Its order: the centre, five along the top, the two sides, three along the bottom.
  return [1, 2, 3, 4, 5, 7, 10, 9, 8, 6].map((i) => points[i] as [number, number])
}
