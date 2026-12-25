/** The shortest way along the paths between two points, or why there is none. */
import { distance, type Network, type Point, project, type Stretch } from './network'

/** How far from a tapped point a path is looked for, at least. */
export const SNAP_M = 30
/** Seen from far, this many pixels of the screen: a finger is no more precise (spec 015). */
export const SNAP_PX = 24
/** And never farther than this: a path that far away is another place. */
export const SNAP_CAP_M = 300
/** The reach of a point tapped where `SNAP_PX` pixels are this many metres. */
export const snapReach = (pixelsM: number) => Math.min(SNAP_CAP_M, Math.max(SNAP_M, pixelsM))
/** How far a path is looked for from each of the two points. */
export type Reach = readonly [from: number, to: number]
/** The farthest apart two points can be, in a straight line. */
export const MAX_STRAIGHT_M = 10_000
/** A way this many times longer than the straight distance, its two leads included, is not followed. */
export const MAX_DETOUR = 4

/** Two points that meet the paths at the same place have none to follow between them. */
const LEAST_PATH_M = 1
/** Metres in a straight line from each of the two points to the path. */
export type Leads = readonly [from: number, to: number]

/** Set when a path nearer to a point was left out, as it does not go to the other. */
type Nearer = { nearer?: true }

export type Route = Nearer &
  (
    | {
        ok: true
        /** From the first point to the path, along it and to the second point. */
        points: Point[]
        /** Metres along the paths, without the two leads. */
        pathM: number
        leads: Leads
      }
    | { ok: false; reason: 'no-path' | 'not-connected' | 'too-far' }
    | { ok: false; reason: 'detour'; pathM: number }
  )

interface End {
  stretch: Stretch
  point: Point
  metres: number
}

/** For each piece of the network, the stretch of path nearest to a point, within reach of it. */
function nearest({ points, paths, pieces }: Network, p: Point, reach: number) {
  const best = new Map<number, End>()
  for (const stretch of paths) {
    const near = project(p, points[stretch[0]] as Point, points[stretch[1]] as Point)
    if (near.metres > reach) continue
    const piece = pieces[stretch[0]] as number
    if (near.metres < (best.get(piece)?.metres ?? Number.POSITIVE_INFINITY)) {
      best.set(piece, { stretch, point: near.point, metres: near.metres })
    }
  }
  return best
}

/**
 * Where both points meet the same piece of the network, the nearest to them. The path nearest to
 * one of them can be a scrap that joins nothing, with the one that goes to the other beside it. A
 * piece that both meet at the same place has nothing to follow, so any other goes before it.
 */
function meet(starts: Map<number, End>, ends: Map<number, End>) {
  let best: { start: End; end: End; metres: number; follows: boolean } | undefined
  for (const [piece, start] of starts) {
    const end = ends.get(piece)
    if (!end) continue
    const metres = start.metres + end.metres
    const follows = distance(start.point, end.point) >= LEAST_PATH_M
    if (!best || (follows === best.follows ? metres < best.metres : follows)) {
      best = { start, end, metres, follows }
    }
  }
  const least = (near: Map<number, End>) => Math.min(...[...near.values()].map((e) => e.metres))
  return best && { ...best, nearer: least(starts) + least(ends) < best.metres }
}

/** A heap that gives back the entry with the lowest `rank` first. */
function createQueue<T extends { rank: number }>() {
  const heap: T[] = []
  const swap = (i: number, j: number) => {
    const held = heap[i] as T
    heap[i] = heap[j] as T
    heap[j] = held
  }
  const lower = (i: number, j: number) => (heap[i] as T).rank < (heap[j] as T).rank
  return {
    push(entry: T) {
      heap.push(entry)
      for (let i = heap.length - 1; i > 0; ) {
        const up = (i - 1) >> 1
        if (!lower(i, up)) break
        swap(i, up)
        i = up
      }
    },
    pop(): T | undefined {
      const first = heap[0]
      const last = heap.pop()
      if (heap.length === 0 || !last) return first
      heap[0] = last
      for (let i = 0; ; ) {
        let low = i
        for (const child of [2 * i + 1, 2 * i + 2]) {
          if (child < heap.length && lower(child, low)) low = child
        }
        if (low === i) return first
        swap(i, low)
        i = low
      }
    },
  }
}

/** A* from a point on one stretch to a point on another, both given by `meet`. */
function shortest({ points, neighbours }: Network, from: End, to: End) {
  const at = (id: number) => points[id] as Point
  const cost = new Map<number, number>()
  const before = new Map<number, number>()
  const queue = createQueue<{ id: number; rank: number; metres: number }>()
  const reach = (id: number, metres: number, via?: number) => {
    if (metres >= (cost.get(id) ?? Number.POSITIVE_INFINITY)) return
    cost.set(id, metres)
    if (via === undefined) before.delete(id)
    else before.set(id, via)
    queue.push({ id, metres, rank: metres + distance(at(id), to.point) })
  }
  for (const id of from.stretch) reach(id, distance(from.point, at(id)))

  const sameStretch = from.stretch === to.stretch
  let best = sameStretch ? distance(from.point, to.point) : Number.POSITIVE_INFINITY
  let last: number | undefined
  for (let next = queue.pop(); next && next.rank < best; next = queue.pop()) {
    const { id, metres } = next
    if (metres > (cost.get(id) as number)) continue
    if (to.stretch.includes(id) && metres + distance(at(id), to.point) < best) {
      best = metres + distance(at(id), to.point)
      last = id
    }
    for (const other of neighbours[id] as number[]) {
      reach(other, metres + distance(at(id), at(other)), id)
    }
  }
  if (best === Number.POSITIVE_INFINITY) return undefined
  const along: Point[] = []
  for (let id = last; id !== undefined; id = before.get(id)) along.push(at(id))
  return { metres: best, points: [from.point, ...along.reverse(), to.point] }
}

export function findPath(
  network: Network,
  from: Point,
  to: Point,
  reach: Reach = [SNAP_M, SNAP_M],
): Route {
  const straight = distance(from, to)
  if (straight > MAX_STRAIGHT_M) return { ok: false, reason: 'too-far' }
  const starts = nearest(network, from, reach[0])
  const ends = nearest(network, to, reach[1])
  if (starts.size === 0 || ends.size === 0) return { ok: false, reason: 'no-path' }
  const met = meet(starts, ends)
  const found = met && shortest(network, met.start, met.end)
  if (!found) return { ok: false, reason: 'not-connected' }
  const { start, end } = met
  const nearer: Nearer = met.nearer ? { nearer: true } : {}
  if (found.metres < LEAST_PATH_M) return { ok: false, reason: 'no-path', ...nearer }
  const leads: Leads = [start.metres, end.metres]
  if (leads[0] + found.metres + leads[1] > MAX_DETOUR * straight) {
    return { ok: false, reason: 'detour', pathM: found.metres, ...nearer }
  }
  const all = [from, ...found.points, to]
  // A tap on the path, or on a corner of it, gives the same point twice.
  const points = all.filter((p, i) => i === 0 || distance(p, all[i - 1] as Point) > 0)
  return { ok: true, points, pathM: found.metres, leads, ...nearer }
}
