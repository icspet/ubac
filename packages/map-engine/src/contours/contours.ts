/**
 * Contour lines of a grid of elevations (marching squares). Pure, so it runs in the contour worker
 * and in tests. NaN is no data: a cell that touches it has no line (spec 011).
 */

/** The first tile zoom with lines, and the first with the close interval. */
export const CONTOUR_MIN_ZOOM = 12
const CLOSE_ZOOM = 14

/**
 * Metres between lines at a tile zoom, and between the thicker ones that carry the altitude. Where
 * the elevation is `coarse`, upsampled from a coarser tile, 20 m lines would show a detail the
 * data does not have: only the 100 m ones are drawn.
 */
export function contourInterval(z: number, coarse = false) {
  if (z < CONTOUR_MIN_ZOOM) return undefined
  if (z < CLOSE_ZOOM) return { interval: 100, index: 500 }
  return { interval: coarse ? 100 : 20, index: 100 }
}

export type Point = [x: number, y: number]

export interface Contour {
  level: number
  /** In grid coordinates: `[column, row]`, fractional. */
  points: Point[]
}

interface Level {
  /** Where each crossed edge of the grid is crossed. */
  at: Map<number, Point>
  /** The edges each one is joined to, two at most. */
  next: Map<number, number[]>
}

/**
 * The lines of every multiple of `interval` over 0 m in a `size` by `size` grid. A value on the
 * level counts as above it, so a flat area at a level has its line along its edge only.
 */
export function traceContours(values: Float32Array, size: number, interval: number): Contour[] {
  const levels = new Map<number, Level>()
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const i = y * size + x
      const a = values[i] as number
      const b = values[i + 1] as number
      const c = values[i + size + 1] as number
      const d = values[i + size] as number
      // NaN makes both NaN, and no level passes the test.
      const low = Math.min(a, b, c, d)
      const high = Math.max(a, b, c, d)
      for (let k = Math.max(1, Math.floor(low / interval) + 1); k * interval <= high; k++) {
        cross(levels, k * interval, x, y, size, a, b, c, d)
      }
    }
  }
  return [...levels].sort(([a], [b]) => a - b).flatMap(([level, edges]) => join(level, edges))
}

/** Adds the one or two segments of a level in the cell with corners a b over d c. */
function cross(
  levels: Map<number, Level>,
  level: number,
  x: number,
  y: number,
  size: number,
  a: number,
  b: number,
  c: number,
  d: number,
): void {
  let found = levels.get(level)
  if (!found) {
    found = { at: new Map(), next: new Map() }
    levels.set(level, found)
  }
  const { at, next } = found
  // An edge is named by its first node and its direction, so two cells share its name.
  const top = (y * size + x) * 2
  const left = top + 1
  const right = left + 2
  const bottom = top + size * 2
  const crossed: number[] = []
  const edge = (id: number, from: number, to: number, px: number, py: number, across: boolean) => {
    if (from >= level === to >= level) return
    const t = (level - from) / (to - from)
    at.set(id, across ? [px + t, py] : [px, py + t])
    crossed.push(id)
  }
  edge(top, a, b, x, y, true)
  edge(right, b, c, x + 1, y, false)
  edge(bottom, d, c, x, y + 1, true)
  edge(left, a, d, x, y, false)
  const link = (p: number, q: number) => {
    for (const [from, to] of [
      [p, q],
      [q, p],
    ] as const) {
      const list = next.get(from)
      if (list) list.push(to)
      else next.set(from, [to])
    }
  }
  const [p, q, r, s] = crossed as [number, number, number?, number?]
  if (r === undefined || s === undefined) {
    link(p, q)
    return
  }
  // A saddle: the middle of the cell says which two corners are joined through it.
  if ((a + b + c + d) / 4 >= level === a >= level) {
    link(p, q)
    link(r, s)
  } else {
    link(s, p)
    link(q, r)
  }
}

/** Chains the segments of a level into lines: the open ones from their ends, then the rings. */
function join(level: number, { at, next }: Level): Contour[] {
  const lines: Contour[] = []
  const walk = (start: number) => {
    const points: Point[] = []
    let id: number | undefined = start
    while (id !== undefined) {
      const point = at.get(id) as Point
      const last = points.at(-1)
      if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point)
      const to: number | undefined = next.get(id)?.pop()
      if (to !== undefined) {
        const back = next.get(to) as number[]
        back.splice(back.indexOf(id), 1)
      }
      id = to
    }
    if (points.length > 1) lines.push({ level, points })
  }
  for (const [id, to] of next) if (to.length === 1) walk(id)
  for (const [id, to] of next) if (to.length > 0) walk(id)
  return lines
}

/**
 * Drops the points less than `tolerance` off the line they leave (Douglas-Peucker). Those `held`
 * are never dropped.
 */
export function simplify(
  points: Point[],
  tolerance: number,
  held: (point: Point) => boolean = () => false,
): Point[] {
  const keep = new Uint8Array(points.length)
  const spans: [number, number][] = []
  let from = 0
  keep[0] = 1
  for (let i = 1; i < points.length; i++) {
    if (i < points.length - 1 && !held(points[i] as Point)) continue
    keep[i] = 1
    spans.push([from, i])
    from = i
  }
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [first, last] = span
    const [ax, ay] = points[first] as Point
    const [bx, by] = points[last] as Point
    const length = Math.hypot(bx - ax, by - ay)
    let far = tolerance
    let index = 0
    for (let i = first + 1; i < last; i++) {
      const [x, y] = points[i] as Point
      // A ring starts where it ends: there the distance is to that point.
      const off = length
        ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length
        : Math.hypot(x - ax, y - ay)
      if (off > far) {
        far = off
        index = i
      }
    }
    if (!index) continue
    keep[index] = 1
    spans.push([first, index], [index, last])
  }
  return points.filter((_, i) => keep[i])
}
