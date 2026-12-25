/**
 * The paths as points and the stretches between them, in metres on a flat plane. Lines that share
 * a point meet there. A loose end that stops short of another path is joined to it: in the tiles,
 * many junctions share no point.
 */

/** How far a loose end reaches for a path. */
export const JOIN_M = 8
/** Side of the squares that the stretches are sorted into, to look for the ones near a point. */
const CELL_M = 64

export type Point = [number, number]
export type Line = Point[]
/** Two points of the network, by index. */
export type Stretch = [number, number]

export interface Network {
  points: Point[]
  /** The stretches of the paths. */
  paths: Stretch[]
  /** For each point, the ones it can walk to: along a path, or across a join. */
  neighbours: number[][]
  /** For each point, a number shared by all the points it can walk to. */
  pieces: number[]
}

/** The point of a stretch nearest to `p`: how far along it (0 to 1) and how far away. */
export function project(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const square = dx * dx + dy * dy
  const t = square
    ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / square))
    : 0
  const point: Point = [a[0] + dx * t, a[1] + dy * t]
  return { t, point, metres: Math.hypot(p[0] - point[0], p[1] - point[1]) }
}

export const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1])

function graph(points: Point[], stretches: Stretch[]) {
  const neighbours: number[][] = points.map(() => [])
  for (const [a, b] of stretches) {
    neighbours[a]?.push(b)
    neighbours[b]?.push(a)
  }
  return neighbours
}

/** Points that share a number can walk to each other. */
function piecesOf(neighbours: number[][]) {
  const pieces: number[] = new Array(neighbours.length).fill(-1)
  for (let first = 0; first < pieces.length; first++) {
    if (pieces[first] !== -1) continue
    pieces[first] = first
    const left = [first]
    for (let at = left.pop(); at !== undefined; at = left.pop()) {
      for (const next of neighbours[at] as number[]) {
        if (pieces[next] !== -1) continue
        pieces[next] = first
        left.push(next)
      }
    }
  }
  return pieces
}

/** The points an end already walks to in a few metres: joining it to them would add nothing. */
function alreadyReached(end: number, points: Point[], neighbours: number[][]) {
  const reached = new Map([[end, 0]])
  for (const [at, metres] of reached) {
    if (metres >= 2 * JOIN_M) continue
    for (const next of neighbours[at] as number[]) {
      const further = metres + distance(points[at] as Point, points[next] as Point)
      if (!reached.has(next)) reached.set(next, further)
    }
  }
  return reached
}

export function buildNetwork(lines: readonly Line[]): Network {
  const points: Point[] = []
  const ids = new Map<string, number>()
  const idOf = (point: Point) => {
    const key = `${point[0]},${point[1]}`
    let id = ids.get(key)
    if (id === undefined) {
      id = points.push(point) - 1
      ids.set(key, id)
    }
    return id
  }
  const stretches: Stretch[] = []
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = idOf(line[i - 1] as Point)
      const b = idOf(line[i] as Point)
      if (a !== b) stretches.push([a, b])
    }
  }

  const cells = new Map<string, number[]>()
  const cell = (metres: number) => Math.floor(metres / CELL_M)
  stretches.forEach(([a, b], id) => {
    const [ax, ay] = points[a] as Point
    const [bx, by] = points[b] as Point
    for (let x = cell(Math.min(ax, bx) - JOIN_M); x <= cell(Math.max(ax, bx) + JOIN_M); x++) {
      for (let y = cell(Math.min(ay, by) - JOIN_M); y <= cell(Math.max(ay, by) + JOIN_M); y++) {
        const key = `${x},${y}`
        const list = cells.get(key)
        if (list) list.push(id)
        else cells.set(key, [id])
      }
    }
  })

  const neighbours = graph(points, stretches)
  const joins: Stretch[] = []
  /** Where each stretch is cut by the ends that join it. */
  const cuts = new Map<number, { t: number; id: number }[]>()
  const loose = neighbours.flatMap((list, id) => (list.length === 1 ? [id] : []))
  for (const end of loose) {
    const at = points[end] as Point
    const reached = alreadyReached(end, points, neighbours)
    let best: { stretch: number; t: number; point: Point; metres: number } | undefined
    for (const stretch of cells.get(`${cell(at[0])},${cell(at[1])}`) ?? []) {
      const [a, b] = stretches[stretch] as Stretch
      if (reached.has(a) || reached.has(b)) continue
      const near = project(at, points[a] as Point, points[b] as Point)
      if (near.metres <= JOIN_M && (!best || near.metres < best.metres)) {
        best = { stretch, ...near }
      }
    }
    if (!best) continue
    const [a, b] = stretches[best.stretch] as Stretch
    if (best.t === 0 || best.t === 1) {
      joins.push([end, best.t === 0 ? a : b])
      continue
    }
    const id = idOf(best.point)
    joins.push([end, id])
    const list = cuts.get(best.stretch)
    if (list) list.push({ t: best.t, id })
    else cuts.set(best.stretch, [{ t: best.t, id }])
  }

  const paths = stretches.flatMap(([a, b], stretch) => {
    const between = (cuts.get(stretch) ?? []).sort((p, q) => p.t - q.t).map((cut) => cut.id)
    const along = [a, ...between, b]
    return along
      .slice(1)
      .map((to, i): Stretch => [along[i] as number, to])
      .filter(([from, to]) => from !== to)
  })
  // An end that lies on a path became the point that cuts it: there is nothing to cross.
  const crossed = joins.filter(([a, b]) => a !== b)
  const walks = graph(points, [...paths, ...crossed])
  return { points, paths, neighbours: walks, pieces: piecesOf(walks) }
}
