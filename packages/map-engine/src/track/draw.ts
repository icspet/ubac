/**
 * A line drawn by hand, one point at a time. Each step keeps the line before it, for undo. It
 * lives in the page's memory only: nothing here stores or sends it (spec 008, FR-006).
 */
import type { Followed } from '../paths/follow'
import { type Leads, SNAP_M } from '../paths/route'
import { curveLines } from './curve'
import type { TrackLines, TrackPosition } from './track-layer'

/** Why a stretch that was to follow paths is straight: none found, or they could not be read. */
export type StraightReason = Extract<Followed, { ok: false }>['reason'] | 'failed'
export type Answer = { line: TrackPosition[]; leads: Leads } | { reason: StraightReason }

/**
 * A stretch that follows paths, without an answer while it is searched. Each is its own object, so
 * an answer reaches the stretch it was asked for and no other.
 */
export interface PathStretch {
  answer?: Answer
}
/** Between a point and the next: null is free, a curve through the points. */
export type Stretch = PathStretch | null

export interface Line {
  points: TrackPosition[]
  /** One fewer than the points. */
  stretches: Stretch[]
}

export interface Drawing extends Line {
  /** The line before each step, the oldest first. */
  past: Line[]
}

export const EMPTY_DRAWING: Drawing = { points: [], stretches: [], past: [] }

const step = (drawing: Drawing, { points, stretches }: Line): Drawing => ({
  points,
  stretches,
  past: [...drawing.past, { points: drawing.points, stretches: drawing.stretches }],
})

const made = (follow: boolean): Stretch => (follow ? {} : null)

export const addPoint = (drawing: Drawing, at: TrackPosition, follow = false): Drawing =>
  step(drawing, {
    points: [...drawing.points, at],
    stretches: drawing.points.length > 0 ? [...drawing.stretches, made(follow)] : [],
  })

/** The two stretches of the point are made anew, as `follow` says; the others stay. */
export function movePoint(
  drawing: Drawing,
  index: number,
  to: TrackPosition,
  follow = false,
): Drawing {
  if (index < 0 || index >= drawing.points.length) return drawing
  return step(drawing, {
    points: drawing.points.with(index, to),
    stretches: drawing.stretches.map((s, i) => (i === index || i === index - 1 ? made(follow) : s)),
  })
}

export const clear = (drawing: Drawing): Drawing =>
  drawing.points.length > 0 ? step(drawing, EMPTY_DRAWING) : drawing

/** Changes the line now and every one undo goes back to, without a step of the user's. */
const everywhere = (drawing: Drawing, change: (line: Line) => Line): Drawing => ({
  ...change(drawing),
  past: drawing.past.map(change),
})

/**
 * Puts a point where its tap meant, once the terrain under it has loaded. It is not a step of the
 * user's, so it changes the point wherever it appears, undo included, and a path found for where
 * it was is searched again.
 */
export function correctPoint(drawing: Drawing, from: TrackPosition, to: TrackPosition): Drawing {
  const anew = new Map<PathStretch, PathStretch>()
  const redone = (stretch: Stretch) => {
    if (!stretch) return stretch
    const next = anew.get(stretch) ?? {}
    anew.set(stretch, next)
    return next
  }
  return everywhere(drawing, (line) =>
    line.points.includes(from)
      ? {
          points: line.points.map((p) => (p === from ? to : p)),
          stretches: line.stretches.map((s, i) =>
            line.points[i] === from || line.points[i + 1] === from ? redone(s) : s,
          ),
        }
      : line,
  )
}

const replace = (drawing: Drawing, changes: Map<PathStretch, PathStretch>): Drawing =>
  everywhere(drawing, ({ points, stretches }) => ({
    points,
    stretches: stretches.map((s) => (s && changes.get(s)) ?? s),
  }))

/** What the search for a stretch came to. A stretch that is gone takes nothing with it. */
export const answerStretch = (drawing: Drawing, stretch: PathStretch, answer: Answer): Drawing =>
  replace(drawing, new Map([[stretch, { answer }]]))

const reasonOf = (stretch: Stretch) =>
  stretch?.answer && 'reason' in stretch.answer ? stretch.answer.reason : undefined

/** Why stretches of the line are straight, each reason once. */
export const straightReasons = ({ stretches }: Line): StraightReason[] => [
  ...new Set(stretches.map(reasonOf).filter((reason) => reason !== undefined)),
]

/** Searches again for the stretches whose paths could not be read. */
export const retryStretches = (drawing: Drawing): Drawing =>
  replace(
    drawing,
    new Map(
      drawing.stretches.flatMap((s) => (s && reasonOf(s) === 'failed' ? [[s, {}] as const] : [])),
    ),
  )

/** The stretches of the line still to be searched, with their points. */
export const pendingStretches = ({ points, stretches }: Line) =>
  stretches.flatMap((stretch, i) =>
    stretch && !stretch.answer
      ? [{ stretch, from: points[i] as TrackPosition, to: points[i + 1] as TrackPosition }]
      : [],
  )

export const undo = (drawing: Drawing): Drawing => {
  const line = drawing.past.at(-1)
  return line ? { ...line, past: drawing.past.slice(0, -1) } : drawing
}

/**
 * Which of a line is solid and which dashed: what was to follow a path and does not. That is a
 * stretch that found none, and a lead to the path longer than `SNAP_M`.
 */
export interface Dashing {
  solid: TrackLines
  straight: TrackLines
}

export interface DrawnShape {
  /** What is drawn and what is measured: one segment, or none with a point alone. */
  lines: TrackLines
  /** Only when a part of it is dashed. */
  dashes?: Dashing
}

/**
 * The line of the points, as a GPX gives it. Free stretches in a row are one curve through their
 * points; a followed stretch is its path, point for point; one without a path is straight.
 */
export function drawnLine({ points, stretches }: Line): DrawnShape {
  if (points.length < 2) return { lines: [] }
  const out: TrackPosition[] = [points[0] as TrackPosition]
  const solid: TrackLines = []
  const straight: TrackLines = []
  const add = (part: TrackPosition[], into: TrackLines) => {
    for (const p of part.slice(1)) out.push(p)
    into.push(part)
  }
  /** Where the free stretches under way begin. */
  let free = 0
  const curve = (to: number) => {
    if (to > free) add(curveLines([points.slice(free, to + 1)])[0] as TrackPosition[], solid)
  }
  stretches.forEach((stretch, i) => {
    if (!stretch) return
    curve(i)
    free = i + 1
    const from = points[i] as TrackPosition
    const to = points[i + 1] as TrackPosition
    const found = stretch.answer && 'line' in stretch.answer ? stretch.answer : undefined
    if (!found) {
      add([from, to], straight)
      return
    }
    // The line's own ends are the points themselves.
    const line = [from, ...found.line.slice(1, -1), to]
    const begins = found.leads[0] > SNAP_M ? 1 : 0
    const ends = line.length - (found.leads[1] > SNAP_M ? 1 : 0)
    if (begins) add(line.slice(0, 2), straight)
    add(line.slice(begins, ends), solid)
    if (ends < line.length) add(line.slice(-2), straight)
  })
  curve(points.length - 1)
  return straight.length > 0 ? { lines: [out], dashes: { solid, straight } } : { lines: [out] }
}
