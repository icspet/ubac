/**
 * Where to stand to look down a line from its top. The camera is behind and above the highest
 * point, far enough and high enough that the point is at the foot of the screen and the line runs
 * up from it.
 */
import { MAP_MAX_PITCH } from '../camera'
import { TERRAIN_EXAGGERATION } from '../style'
import { between, lineLength, metresBetween } from './line'
import { interpolateElevations } from './summary'
import type { TrackLines, TrackPosition } from './track-layer'
import { groundElevation } from './uphill'

/** Metres from the camera to the top. */
const DISTANCE = 250
/** The most and least degrees from straight down that the camera sees the top at. */
const WIDEST = 55
const NARROWEST = 15
/** Degrees it looks down more steeply than the first metres of the line, so that they show. */
const OVER_SLOPE = 8
/** The metres down the line whose slope says how steeply to look. */
const FIRST_METRES = [25, 50, 100, 150]
/** How many degrees under the middle of the screen the top is, unless told. */
const BELOW = 12
/** How far down the line the camera is turned towards, and checked to be in sight. */
const HEADING_REACH = 250
/**
 * A highest point this close to an end is that end: measured heights often peak a few metres in,
 * and the start of the line must not be left off the screen.
 */
const AT_THE_END = 50
/** The least the camera stands over the ground under it. */
const OVER_GROUND = 30
/** The least a sight line passes over a ridge, up to `SIGHT` of its way. */
const OVER_RIDGE = 10
/** The most the camera is raised to see over a ridge: a higher one stays in the way. */
const MOST_RAISE = 200
/** How much of each sight line is checked: its end is the ground looked at. */
const SIGHT = 0.6
const SIGHT_SAMPLES = 64
/** How far the ground in the middle of the screen is looked for, and the shortest step. */
const LOOK_FAR = 8000
const LOOK_STEP = 10
/** The most metres the ground met may stand over the ray that meets it. */
const STEP_UP = 10
/** How much the camera tilts down each time its middle would meet no ground to rest on. */
const TILT_STEP = 2
const METRES_PER_DEGREE = 111_320
const DEGREES = 180 / Math.PI

export interface TopView {
  /** The camera, and its altitude in metres as the terrain is drawn. */
  from: [number, number]
  fromAltitude: number
  /** What is in the middle of the screen. */
  to: [number, number]
  toAltitude: number
}

/** Elevation of the terrain as it is drawn (exaggerated), or null where it is not known. */
export type DrawnGround = (lng: number, lat: number) => number | null

/** The measured columns of a line, as the line they were read along. */
export function linesOfColumns(
  columns: readonly { lng: number; lat: number; segment: number; elevation: number | null }[],
): TrackLines {
  const lines: TrackLines = []
  for (const { lng, lat, segment, elevation } of columns) {
    lines[segment] ??= []
    lines[segment].push(elevation === null ? [lng, lat] : [lng, lat, elevation])
  }
  return lines.filter(Boolean)
}

/** The highest point of the line, and the longer of the two ways that lead from it. */
function wayDown(lines: TrackLines) {
  let best: { line: TrackPosition[]; at: number; ele: number } | null = null
  for (const line of lines) {
    for (let at = 0; at < line.length; at++) {
      const ele = groundElevation(line[at]?.[2])
      if (ele !== undefined && (!best || ele > best.ele)) best = { line, at, ele }
    }
  }
  if (!best) return null
  const on = best.line.slice(best.at)
  const back = best.line.slice(0, best.at + 1).reverse()
  const [onLength, backLength] = [lineLength([on]), lineLength([back])]
  if (!(Math.max(onLength, backLength) > 0)) return null
  const forwards = onLength >= backLength
  if (Math.min(onLength, backLength) <= AT_THE_END) {
    const way = forwards ? best.line : [...best.line].reverse()
    return { way, length: onLength + backLength, ele: best.ele }
  }
  return { way: forwards ? on : back, length: Math.max(onLength, backLength), ele: best.ele }
}

/** The point so many metres along a run of points. */
function along(way: TrackPosition[], metres: number): TrackPosition {
  let left = metres
  for (let i = 1; i < way.length; i++) {
    const [a, b] = [way[i - 1] as TrackPosition, way[i] as TrackPosition]
    const span = metresBetween(a, b)
    if (span >= left && span > 0) return between(a, b, left / span)
    left -= span
  }
  return way.at(-1) as TrackPosition
}

/** Elevation of the line so many metres along the way, as drawn; the last known one past it. */
function lineGround(way: TrackPosition[], metres: number, top: number): number {
  const ele = groundElevation(along(way, Math.max(0, metres))[2])
  return (ele ?? top) * TERRAIN_EXAGGERATION
}

/** Degrees from straight down at which the top is seen: steeper for a steeper way down from it. */
function standingAngle(way: TrackPosition[], length: number, top: number): number {
  let steepest = 0
  for (const metres of FIRST_METRES) {
    const d = Math.min(metres, length)
    const fall = top * TERRAIN_EXAGGERATION - lineGround(way, d, top)
    steepest = Math.max(steepest, fall / d)
  }
  const open = steepest > 0 ? Math.atan(1 / steepest) * DEGREES - OVER_SLOPE : WIDEST
  return Math.min(WIDEST, Math.max(NARROWEST, open))
}

/**
 * Null when the line has no elevation to tell which end is up. `below` is how many degrees under
 * the middle of the screen the top is to be.
 */
export function viewFromTop(lines: TrackLines, ground: DrawnGround, below = BELOW): TopView | null {
  const down = wayDown(interpolateElevations(lines))
  if (!down) return null
  const { way, length, ele } = down
  const top = way[0] as TrackPosition
  const ahead = along(way, Math.min(length, HEADING_REACH))

  // Metres east and north of the top.
  const perLng = METRES_PER_DEGREE * Math.cos(top[1] / DEGREES)
  const east = (ahead[0] - top[0]) * perLng
  const north = (ahead[1] - top[1]) * METRES_PER_DEGREE
  const span = Math.hypot(east, north)
  // A way that comes back to where it starts has no heading: north, as good as any.
  const [x, y] = span > 0 ? [east / span, north / span] : [0, 1]
  const angle = standingAngle(way, length, ele) / DEGREES
  const back = DISTANCE * Math.sin(angle)
  const from: [number, number] = [
    top[0] - (x * back) / perLng,
    top[1] - (y * back) / METRES_PER_DEGREE,
  ]
  const at = (far: number): [number, number] => [
    from[0] + (x * far) / perLng,
    from[1] + (y * far) / METRES_PER_DEGREE,
  ]

  const drawn = (metres: number) => ground(top[0], top[1]) ?? metres * TERRAIN_EXAGGERATION
  const topAltitude = drawn(ele)
  const standing = topAltitude + DISTANCE * Math.cos(angle)
  const under = ground(from[0], from[1])
  let altitude = Math.max(standing, under === null ? standing : under + OVER_GROUND)
  // A ridge between the camera and the line: high enough for each sight line to pass over it.
  for (const metres of [0, FIRST_METRES[2] as number, HEADING_REACH]) {
    const point = along(way, Math.min(length, metres))
    const end =
      ground(point[0], point[1]) ?? (groundElevation(point[2]) ?? ele) * TERRAIN_EXAGGERATION
    for (let i = 1; i <= SIGHT_SAMPLES; i++) {
      const t = (i / SIGHT_SAMPLES) * SIGHT
      const height = ground(from[0] + (point[0] - from[0]) * t, from[1] + (point[1] - from[1]) * t)
      if (height === null) continue
      // The sight line at `t` is `altitude * (1 - t) + end * t`.
      const needed = (height + OVER_RIDGE - end * t) / (1 - t)
      altitude = Math.max(altitude, Math.min(needed, standing + MOST_RAISE))
    }
  }

  // The top stays `below` the middle from wherever the camera ended up. The middle of the screen
  // is where that ray meets the ground: the map keeps its middle there.
  const toTop = Math.atan2(back, altitude - topAltitude) * DEGREES
  /** How many metres the ground stands over the ray there. */
  const over = (far: number, pitch: number) => {
    const [lng, lat] = at(far)
    const height = ground(lng, lat) ?? lineGround(way, far - back, ele)
    return height - (altitude - far / Math.tan(pitch / DEGREES))
  }
  for (let pitch = Math.min(MAP_MAX_PITCH, toTop + below); pitch > TILT_STEP; pitch -= TILT_STEP) {
    let before = 0
    for (let far = LOOK_STEP; far <= LOOK_FAR; far += Math.max(LOOK_STEP, far / 100)) {
      if (over(far, pitch) < 0) {
        before = far
        continue
      }
      let after = far
      for (let i = 0; i < 8; i++) {
        const half = (before + after) / 2
        if (over(half, pitch) >= 0) after = half
        else before = half
      }
      // The face of a step, as where coarse terrain begins: the map would put its middle on top of
      // it, and the camera that much higher.
      if (over(after, pitch) > STEP_UP) break
      return {
        from,
        fromAltitude: altitude,
        to: at(after),
        toAltitude: altitude - after / Math.tan(pitch / DEGREES),
      }
    }
  }
  // Nothing ahead is met: looking at the top itself.
  return { from, fromAltitude: altitude, to: [top[0], top[1]], toAltitude: topAltitude }
}
