/**
 * Where to stand to look down a line from its top. The camera is a little behind and above the
 * highest point, and looks at a point of the line further down.
 */
import { MAP_MAX_PITCH } from '../camera'
import { TERRAIN_EXAGGERATION } from '../style'
import { between, lineLength, metresBetween } from './line'
import { interpolateElevations } from './summary'
import type { TrackLines, TrackPosition } from './track-layer'
import { groundElevation } from './uphill'

/** Drawn metres of the camera over the ground of the top. */
const HEIGHT = 60
/** Metres the camera stands back from the top. */
const BACK = 60
/** The least the camera stands over the ground under it. */
const OVER_GROUND = 30
/** The least the sight line passes over a ridge. */
const OVER_RIDGE = 10
/** The most the camera is raised to see over a ridge. */
const MOST_RAISE = 200
/** How much of the sight line is checked: its end is the ground looked at. */
const SIGHT = 0.6
const SIGHT_SAMPLES = 64
/** The point looked at, as a share of the way down and in metres along it. */
const REACH_SHARE = 0.5
const MIN_REACH = 200
const MAX_REACH = 1200
/** How far, and in what steps, the ground in the middle of a lifted view is looked for. */
const LOOK_FAR = 8000
const LOOK_STEP = 10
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
  const length = Math.max(onLength, backLength)
  if (!(length > 0)) return null
  return { way: onLength >= backLength ? on : back, length, ele: best.ele }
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

/**
 * Null when the line has no elevation to tell which end is up. `lift` is how many degrees the
 * camera looks above the point of the line, to leave it below the middle of the screen; it needs
 * the drawn ground.
 */
export function viewFromTop(lines: TrackLines, ground: DrawnGround, lift = 0): TopView | null {
  const down = wayDown(interpolateElevations(lines))
  if (!down) return null
  const top = down.way[0] as TrackPosition
  const reach = Math.min(
    down.length,
    Math.max(MIN_REACH, Math.min(MAX_REACH, down.length * REACH_SHARE)),
  )
  const target = along(down.way, reach)

  // Metres east and north of the top.
  const perLng = METRES_PER_DEGREE * Math.cos(top[1] / DEGREES)
  const east = (target[0] - top[0]) * perLng
  const north = (target[1] - top[1]) * METRES_PER_DEGREE
  const ahead = Math.hypot(east, north)
  // A way that ends where it starts has no heading: north, as good as any.
  const [x, y] = ahead > 0 ? [east / ahead, north / ahead] : [0, 1]
  const from: [number, number] = [
    top[0] - (x * BACK) / perLng,
    top[1] - (y * BACK) / METRES_PER_DEGREE,
  ]
  const to: [number, number] = [target[0], target[1]]

  const drawn = (ele: number) => ele * TERRAIN_EXAGGERATION
  const topAltitude = ground(top[0], top[1]) ?? drawn(down.ele)
  const targetAltitude = ground(to[0], to[1]) ?? drawn(groundElevation(target[2]) ?? down.ele)
  const standing = topAltitude + HEIGHT
  const under = ground(from[0], from[1])
  let altitude = Math.max(standing, under === null ? standing : under + OVER_GROUND)
  // A ridge between the camera and what it looks at: high enough for the sight line to pass over.
  for (let i = 1; i <= SIGHT_SAMPLES; i++) {
    const t = (i / SIGHT_SAMPLES) * SIGHT
    const height = ground(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t)
    if (height === null) continue
    const needed = OVER_RIDGE + (height - targetAltitude * t) / (1 - t)
    altitude = Math.max(altitude, Math.min(needed, standing + MOST_RAISE))
  }

  const across = Math.hypot((to[0] - from[0]) * perLng, (to[1] - from[1]) * METRES_PER_DEGREE)
  // The map tilts no further: over ground that does not fall, the camera goes higher instead.
  altitude = Math.max(altitude, targetAltitude + across / Math.tan(MAP_MAX_PITCH / DEGREES))
  const view: TopView = { from, fromAltitude: altitude, to, toAltitude: targetAltitude }
  if (lift <= 0) return view

  // Looking above the point: the middle of the screen is where that higher ray meets the ground.
  // The map keeps its middle on the ground, so a point in the air would move the camera.
  const aim = Math.min(
    MAP_MAX_PITCH,
    Math.atan2(across, altitude - targetAltitude) * DEGREES + lift,
  )
  const fall = 1 / Math.tan(aim / DEGREES)
  for (let far = across + LOOK_STEP; far <= LOOK_FAR; far += LOOK_STEP) {
    const lng = from[0] + (x * far) / perLng
    const lat = from[1] + (y * far) / METRES_PER_DEGREE
    const height = ground(lng, lat)
    const ray = altitude - far * fall
    if (height !== null && height >= ray) return { ...view, to: [lng, lat], toAltitude: ray }
  }
  return view
}
