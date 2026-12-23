/**
 * A line drawn by hand, one point at a time. Each step keeps the points before it, for undo. It
 * lives in the page's memory only: nothing here stores or sends it (spec 008, FR-006).
 */
import { curveLines } from './curve'
import type { TrackLines, TrackPosition } from './track-layer'

export interface Drawing {
  points: TrackPosition[]
  /** The points before each step, the oldest first. */
  past: TrackPosition[][]
}

export const EMPTY_DRAWING: Drawing = { points: [], past: [] }

const step = (drawing: Drawing, points: TrackPosition[]): Drawing => ({
  points,
  past: [...drawing.past, drawing.points],
})

export const addPoint = (drawing: Drawing, at: TrackPosition): Drawing =>
  step(drawing, [...drawing.points, at])

export const movePoint = (drawing: Drawing, index: number, to: TrackPosition): Drawing =>
  index >= 0 && index < drawing.points.length
    ? step(drawing, drawing.points.with(index, to))
    : drawing

export const clear = (drawing: Drawing): Drawing =>
  drawing.points.length > 0 ? step(drawing, []) : drawing

/**
 * Puts a point where its tap meant, once the terrain under it has loaded. It is not a step of the
 * user's, so it changes the point wherever it appears, undo included.
 */
export function correctPoint(drawing: Drawing, from: TrackPosition, to: TrackPosition): Drawing {
  const fix = (points: TrackPosition[]) =>
    points.includes(from) ? points.map((p) => (p === from ? to : p)) : points
  return { points: fix(drawing.points), past: drawing.past.map(fix) }
}

export function undo(drawing: Drawing): Drawing {
  const points = drawing.past.at(-1)
  return points ? { points, past: drawing.past.slice(0, -1) } : drawing
}

/**
 * The line of the points, as a GPX gives it: one point alone is not a line yet. It is the curve
 * through them, and what is measured as well as what is drawn.
 */
export const drawnLines = (points: TrackPosition[]): TrackLines =>
  points.length > 1 ? curveLines([points]) : []
