/**
 * A soft curve through the points of a line: centripetal Catmull-Rom, which makes no loops or cusps
 * inside a stretch, held back towards the straight line by an amount. It works in degrees with the
 * longitudes squeezed by the latitude, close enough to metres over one stretch.
 */
import { metresBetween } from './line'
import type { TrackLines, TrackPosition } from './track-layer'

/** How far from the straight line towards the full curve: 0 is straight, 1 the whole curve. */
export const CURVE_AMOUNT = 0.5
/** Metres a recorded track may be drawn away from its own straight lines (spec 004, FR-011). */
export const GPX_MAX_DEVIATION = 3
/** No stretch leaves its chord by more than this part of its length, however sharp the turn. */
const MAX_PART = 0.15
/** Pieces a stretch is cut into at most; 2, 4, 8 and 16 are used. */
const MAX_PIECES = 16
/** About one piece for each of these metres. */
const PIECE_METRES = 5
/** A curve this close to its chord is drawn as the chord, so a dense track gains no points. */
const STRAIGHT_METRES = 0.5

type Vector = [number, number]

/** Longitude is never wrapped: a stretch across the antimeridian stays as the straight line was. */
const crosses = (a: TrackPosition, b: TrackPosition) => Math.abs(a[0] - b[0]) > 180

const samePlace = (a: TrackPosition, b: TrackPosition) => a[0] === b[0] && a[1] === b[1]

/** The tangent at `b`, for the stretch of length `knot` on one side of it. */
function tangent(a: Vector, b: Vector, c: Vector, knot: number): Vector {
  const ab = Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1]))
  const bc = Math.sqrt(Math.hypot(c[0] - b[0], c[1] - b[1]))
  const at = (i: 0 | 1) =>
    knot * ((b[i] - a[i]) / ab - (c[i] - a[i]) / (ab + bc) + (c[i] - b[i]) / bc)
  return [at(0), at(1)]
}

/** The points after `a` up to `b`, `b` included. `before` and `after` shape the turn at each end. */
function stretch(
  before: TrackPosition | undefined,
  a: TrackPosition,
  b: TrackPosition,
  after: TrackPosition | undefined,
  maxMetres: number,
  amount: number,
): TrackPosition[] {
  const squeeze = Math.cos((a[1] * Math.PI) / 180)
  const flat = (p: TrackPosition): Vector => [(p[0] - a[0]) * squeeze, p[1] - a[1]]
  const p1: Vector = [0, 0]
  const p2 = flat(b)
  const chord: Vector = [p2[0], p2[1]]
  const length = metresBetween(a, b)
  // Too short to leave its chord by what would be seen.
  if (MAX_PART * length < STRAIGHT_METRES) return [b]
  const knot = Math.sqrt(Math.hypot(...chord))
  // With no point beyond an end, the curve leaves it straight along the chord.
  const m1 = before ? tangent(flat(before), p1, p2, knot) : chord
  const m2 = after ? tangent(p1, p2, flat(after), knot) : chord

  const chordLength = Math.hypot(...chord)
  // The curve is never further than 4/27 of what its tangents differ from the chord, so most of a
  // recorded track is told straight without working out any of its points.
  const bound =
    (4 / 27) *
    (Math.hypot(m1[0] - chord[0], m1[1] - chord[1]) +
      Math.hypot(m2[0] - chord[0], m2[1] - chord[1]))
  if (!(amount * (bound / (chordLength || 1)) * length >= STRAIGHT_METRES)) return [b]

  /** How far the full curve is from the point of the chord at `u`. */
  const offset = (u: number): Vector => {
    const [u2, u3] = [u * u, u * u * u]
    const at = (i: 0 | 1) =>
      (u3 - 2 * u2 + u) * m1[i] + (-2 * u3 + 3 * u2) * chord[i] + (u3 - u2) * m2[i] - u * chord[i]
    return [at(0), at(1)]
  }
  const offsets = Array.from({ length: MAX_PIECES + 1 }, (_, k) => offset(k / MAX_PIECES))
  const widest = (Math.max(...offsets.map((o) => Math.hypot(...o))) / (chordLength || 1)) * length
  if (!(widest > 0)) return [b]
  const share = Math.min(amount, Math.min(maxMetres, MAX_PART * length) / widest)
  if (share * widest < STRAIGHT_METRES) return [b]

  let pieces = 2
  while (pieces < MAX_PIECES && pieces < length / PIECE_METRES) pieces *= 2
  const out: TrackPosition[] = []
  for (let k = 1; k < pieces; k++) {
    const u = k / pieces
    const [x, y] = offsets[(k * MAX_PIECES) / pieces] as Vector
    out.push([a[0] + (u * chord[0] + share * x) / squeeze, a[1] + u * chord[1] + share * y])
  }
  out.push(b)
  return out
}

/**
 * Each segment as a curve through all its points, in order; segments are never joined. A point
 * repeated in place counts once. Points added between two have no elevation: it is for drawing, and
 * for measuring a line drawn by hand, which has none.
 */
export function curveLines(
  lines: TrackLines,
  maxMetres = Infinity,
  amount: number = CURVE_AMOUNT,
): TrackLines {
  if (amount <= 0) return lines
  return lines.map((line) => {
    const points = line.filter((p, i) => i === 0 || !samePlace(p, line[i - 1] as TrackPosition))
    if (points.length < 3) return line
    const out: TrackPosition[] = [points[0] as TrackPosition]
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1] as TrackPosition
      const b = points[i] as TrackPosition
      if (crosses(a, b)) {
        out.push(b)
        continue
      }
      const before = points[i - 2]
      const after = points[i + 1]
      for (const p of stretch(
        before && !crosses(before, a) ? before : undefined,
        a,
        b,
        after && !crosses(b, after) ? after : undefined,
        maxMetres,
        amount,
      )) {
        out.push(p)
      }
    }
    return out
  })
}
