/**
 * A damped spring for the view switcher highlight, in pixels and seconds with unit mass.
 * Stiffness comes from the Segmented control study on designbookmark.com. Its damping ratio of
 * 0.58 overshot by a tenth of the move, which on the long Europe to Chamonix move threw the
 * highlight past the end of the switcher; at about 0.81 it overshoots by roughly 1 %.
 */
export const VIEW_SWITCH_SPRING = { stiffness: 300, damping: 28 } as const

export interface Spring {
  x: number
  v: number
  target: number
}

/** A frame longer than this (a stalled tab, a busy main thread) counts as this long. */
const MAX_FRAME = 1 / 30
/** Sub-steps per frame keep the explicit integration stable at the stiffness above. */
const SUBSTEPS = 4
/** Closer than this and slower than that, the highlight is on its label. */
const REST_DISTANCE = 0.05
const REST_SPEED = 0.5

export function atRest(s: Spring): boolean {
  return Math.abs(s.x - s.target) < REST_DISTANCE && Math.abs(s.v) < REST_SPEED
}

/** Advances one animation frame of `dt` seconds. Snaps onto the target once at rest. */
export function advance(s: Spring, dt: number): Spring {
  const { stiffness: k, damping: c } = VIEW_SWITCH_SPRING
  const h = Math.min(dt, MAX_FRAME) / SUBSTEPS
  let { x, v } = s
  for (let i = 0; i < SUBSTEPS; i++) {
    v += (-k * (x - s.target) - c * v) * h
    x += v * h
  }
  const next = { x, v, target: s.target }
  return atRest(next) ? { x: s.target, v: 0, target: s.target } : next
}

/** Points the spring somewhere new without losing where it is or how fast it moves. */
export function retarget(s: Spring, target: number): Spring {
  return { ...s, target }
}

/** The time between two frames of `springFrames`, in ms. */
export const FRAME_MS = 1000 / 60

/**
 * The whole move of the two springs, a frame every `FRAME_MS`, from where they are to rest. It is
 * worked out at once so that the browser can play it off the main thread.
 */
export function springFrames(pos: Spring, size: Spring): { pos: Spring; size: Spring }[] {
  const frames = [{ pos, size }]
  let [p, s] = [pos, size]
  while (p.x !== p.target || p.v !== 0 || s.x !== s.target || s.v !== 0) {
    p = advance(p, FRAME_MS / 1000)
    s = advance(s, FRAME_MS / 1000)
    frames.push({ pos: p, size: s })
  }
  return frames
}

/**
 * Keeps a span (left edge and width, in px) between `min` and `max`, so the highlight never
 * leaves the switcher while it overshoots or squashes. A span wider than the room fills it.
 */
export function clampSpan(
  left: number,
  width: number,
  min: number,
  max: number,
): { left: number; width: number } {
  const w = Math.min(width, max - min)
  const l = Math.min(Math.max(left, min), max - w)
  return { left: l, width: w }
}

/** Speed in px/s squashes the highlight: up to 22 % wider and half that shorter. */
export function squash(v: number): { x: number; y: number } {
  const s = Math.min(Math.abs(v) / 1400, 0.22)
  return { x: 1 + s, y: 1 - s / 2 }
}
