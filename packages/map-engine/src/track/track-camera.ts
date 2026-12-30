import { type CameraTarget, FLIGHT_MS, MAP_MIN_ZOOM, mercatorY, TILE_SIZE } from '../camera'
import { TERRAIN_EXAGGERATION } from '../style'
import type { TrackLines } from './track-layer'
import { groundElevation } from './uphill'

const PITCH = 55
const MAX_ZOOM = 15
/** MapLibre's camera sits 1.5 times the screen height from the centre (36.87° field of view). */
const CAMERA_DISTANCE = 1.5
const EARTH_CIRCUMFERENCE = 40_075_017
/** Points of the line projected to frame it: enough to follow its shape and its relief. */
const SAMPLES = 500

/** Pixels of each side of the screen that the controls cover. */
export interface Inset {
  top: number
  right: number
  bottom: number
  left: number
}

/** Across and down the screen on a flat map, in world widths, and metres above the sea. */
interface Sample {
  u: number
  v: number
  ele: number | undefined
}

/** A few hundred points of the line, and the ones at its four edges. */
function sampleLine(lines: TrackLines, cos: number, sin: number): Sample[] {
  const total = lines.reduce((sum, line) => sum + line.length, 0)
  const step = Math.max(1, Math.ceil(total / SAMPLES))
  const samples: Sample[] = []
  const edges: Sample[] = []
  let i = 0
  for (const line of lines) {
    for (const [lng, lat, ele] of line) {
      const x = (lng + 180) / 360
      const y = mercatorY(lat)
      const at = {
        u: x * cos + y * sin,
        v: y * cos - x * sin,
        ele: groundElevation(ele),
      }
      if (i++ % step === 0) samples.push(at)
      if (!edges[0] || at.u < edges[0].u) edges[0] = at
      if (!edges[1] || at.u > edges[1].u) edges[1] = at
      if (!edges[2] || at.v < edges[2].v) edges[2] = at
      if (!edges[3] || at.v > edges[3].v) edges[3] = at
    }
  }
  return [...samples, ...edges]
}

/** The straight line that fits the elevations from the top of the screen to the bottom. */
function fitElevation(samples: Sample[]): { at: (v: number) => number; perWorld: number } {
  const known = samples.filter((s): s is Sample & { ele: number } => s.ele !== undefined)
  const n = known.length || 1
  const v = known.reduce((sum, s) => sum + s.v, 0) / n
  const ele = known.reduce((sum, s) => sum + s.ele, 0) / n
  const spread = known.reduce((sum, s) => sum + (s.v - v) ** 2, 0)
  // Metres of rise for each world width up the screen.
  const perWorld =
    spread > 0 ? -known.reduce((sum, s) => sum + (s.v - v) * (s.ele - ele), 0) / spread : 0
  return { at: (where) => ele - perWorld * (where - v), perWorld }
}

/**
 * Where to put the camera to see a whole line: tilted 55° unless `view.pitch` says otherwise, clear of the controls, no closer than
 * z15, and looking up the slope when `uphill` gives its bearing, so a face is seen head on and not
 * from behind its summit. It projects points of the line as the tilted camera will, each at its
 * height when the file has one: the insets leave the room for what that does not tell.
 */
export function cameraForTrack(
  lines: TrackLines,
  size: { width: number; height: number },
  inset: Inset,
  view: { bearing: number; uphill?: number | null; pitch?: number },
  reducedMotion: boolean,
): CameraTarget & { bearing: number } {
  const bearing = view.uphill ?? view.bearing
  const turn = (bearing * Math.PI) / 180
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const samples = sampleLine(lines, cos, sin)
  let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const { u, v } of samples) {
    u0 = Math.min(u0, u)
    u1 = Math.max(u1, u)
    v0 = Math.min(v0, v)
    v1 = Math.max(v1, v)
  }
  const elevation = fitElevation(samples)
  // Pixels of height, as drawn, for each metre of elevation at a zoom of 0.
  const y = ((u0 + u1) / 2) * sin + ((v0 + v1) / 2) * cos
  const latitude = Math.atan(Math.sinh(Math.PI * (1 - 2 * y)))
  const perMetre = (TILE_SIZE * TERRAIN_EXAGGERATION) / (EARTH_CIRCUMFERENCE * Math.cos(latitude))

  const pitch = view.pitch ?? PITCH
  const tilt = (pitch * Math.PI) / 180
  // How much of a step up the map goes up the screen, over ground that rises with it.
  const rise = Math.min(1.5, Math.max(0, (elevation.perWorld * perMetre) / TILE_SIZE))
  const up = Math.cos(tilt) + rise * Math.sin(tilt)
  const distance = CAMERA_DISTANCE * size.height
  const width = Math.max(1, size.width - inset.left - inset.right)
  const height = Math.max(1, size.height - inset.top - inset.bottom)
  // The middle of the free room, from the middle of the screen.
  const targetX = (inset.left - inset.right) / 2
  const targetY = (inset.top - inset.bottom) / 2

  /** The centre that puts the line in the middle of the free room, and whether it fits there. */
  const place = (zoom: number) => {
    const scale = TILE_SIZE * 2 ** zoom
    let cu = (u0 + u1) / 2
    let cv = (v0 + v1) / 2
    let fits = false
    for (let round = 0; round < 16; round++) {
      const ground = elevation.at(cv)
      let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity]
      for (const { u, v, ele } of samples) {
        const dv = (v - cv) * scale
        const h = ele === undefined ? 0 : (ele - ground) * perMetre * 2 ** zoom
        const depth = Math.max(1, distance - dv * Math.sin(tilt) - h * Math.cos(tilt))
        const sx = ((u - cu) * scale * distance) / depth
        const sy = ((dv * Math.cos(tilt) - h * Math.sin(tilt)) * distance) / depth
        left = Math.min(left, sx)
        right = Math.max(right, sx)
        top = Math.min(top, sy)
        bottom = Math.max(bottom, sy)
      }
      const offX = (left + right) / 2 - targetX
      const offY = (top + bottom) / 2 - targetY
      // A box far too big squeezes into the horizon and looks small there, off the middle.
      fits =
        right - left <= width && bottom - top <= height && Math.abs(offX) < 2 && Math.abs(offY) < 2
      cu += offX / scale
      cv += offY / up / scale
    }
    return { cu, cv, fits }
  }

  // Zoom at which the line fills the room on a flat map; the tilt gains less than 1.5 over it.
  const flat = Math.log2(
    Math.min(width / (TILE_SIZE * (u1 - u0)), height / (TILE_SIZE * (v1 - v0))),
  )
  let low = MAP_MIN_ZOOM
  let high = Math.max(low, Math.min(MAX_ZOOM, flat + 1.5))
  if (place(high).fits) low = high
  for (let i = 0; i < 20 && low < high; i++) {
    const mid = (low + high) / 2
    if (place(mid).fits) low = mid
    else high = mid
  }
  const { cu, cv } = place(low)
  const cx = cu * cos - cv * sin
  const cy = cu * sin + cv * cos
  return {
    center: [cx * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))) * 180) / Math.PI],
    zoom: low,
    pitch,
    bearing,
    duration: reducedMotion ? 0 : FLIGHT_MS,
  }
}

/** How far past the free room a line may land. Less than the gap the room keeps to the controls. */
const SLACK = 16
/** The furthest back the camera steps, in zooms, where hardly any room is left. */
const FURTHEST_BACK = -2

/**
 * For a line that is on the screen at `spots`: how to bring it back into the free room, stepping
 * back when it does not fit there. `offset` is where the centre of the screen goes, in pixels.
 * Undefined when the line is clear.
 */
export function backInRoom(
  spots: readonly { x: number; y: number }[],
  size: { width: number; height: number },
  inset: Inset,
): { zoom: number; offset: [number, number] } | undefined {
  const along = (values: number[], length: number, low: number, high: number) => {
    const [first, last] = [Math.min(...values), Math.max(...values)]
    return {
      clear: first >= low - SLACK && last <= length - high + SLACK,
      fits: Math.log2(Math.max(1, length - low - high) / Math.max(1, last - first)),
      from: (first + last - length) / 2,
      to: (low - high) / 2,
    }
  }
  const x = along(
    spots.map((spot) => spot.x),
    size.width,
    inset.left,
    inset.right,
  )
  const y = along(
    spots.map((spot) => spot.y),
    size.height,
    inset.top,
    inset.bottom,
  )
  if (x.clear && y.clear) return undefined
  const zoom = Math.max(FURTHEST_BACK, Math.min(0, x.fits, y.fits))
  return { zoom, offset: [x.to - x.from * 2 ** zoom, y.to - y.from * 2 ** zoom] }
}
