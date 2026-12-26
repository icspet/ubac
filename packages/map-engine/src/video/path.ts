/** Where the video is along the line at each frame, and what its camera looks at. Pure functions. */
import { between, metresBetween } from '../track/line'
import type { TrackLines, TrackPosition } from '../track/track-layer'

/** The video: a sweep of the line, and a hold at its end where the totals are read. */
export const VIDEO = { width: 1080, height: 1920, fps: 30, seconds: 20, holdSeconds: 2.5 } as const

/** Pixels of the video for each point of the map drawn in it, as on a phone. */
export const VIDEO_PIXEL_RATIO = 2

const PITCH = 60
const ZOOM = 14
/** A line longer than this is seen from further away, down to `FAR_ZOOM`. */
const NEAR_METRES = 5000
const FAR_ZOOM = 11.5
/** The camera looks up at what was skied, a little to one side so that the line does not hide itself. */
const LOOK_BACK = 165
/** Shares of the line over which the camera's place and heading are averaged: GPS noise shakes neither. */
const PLACE_REACH = 0.01
const HEADING_BEHIND = 0.12
const HEADING_AHEAD = 0.2
const HEADING_STEP = 0.02

interface Vertex {
  position: TrackPosition
  /** Metres along the line as the profile counts them: the jump from one segment to the next adds none. */
  metres: number
  /** Metres along the line drawn in one stroke, jumps too: what `line-progress` counts. */
  drawn: number
}

export interface VideoPath {
  length: number
  coordinates: [number, number][]
  /** The place at this share (0 to 1) of the line. */
  at: (share: number) => [number, number]
  /** The camera's bearing there. */
  bearing: (share: number) => number
  zoom: number
  /** The `line-progress` of a distance: at the end of a segment, or at the start of the next one. */
  progress: (metres: number, side: 'before' | 'after') => number
  /** Where the jumps between segments start and end, in `line-progress`. */
  gaps: { from: number; to: number; metres: number }[]
}

/**
 * `drawn` is the line as the map draws it, a curve; `measured`, the same segments as the profile
 * measures them. Their lengths differ a little: a distance is the profile's.
 */
export function videoPath(drawn: TrackLines, measured: TrackLines): VideoPath | null {
  const vertices: Vertex[] = []
  const jumps: [Vertex, Vertex][] = []
  drawn.forEach((line, segment) => {
    if (line.length < 2) return
    const own = lengthOf(line)
    const scale = own > 0 ? lengthOf(measured[segment] ?? line) / own : 1
    const last = vertices.at(-1)
    let metres = last?.metres ?? 0
    let along = last ? last.drawn + metresBetween(last.position, line[0] as TrackPosition) : 0
    line.forEach((position, i) => {
      if (i > 0) {
        const step = metresBetween(line[i - 1] as TrackPosition, position)
        metres += step * scale
        along += step
      }
      const vertex = { position, metres, drawn: along }
      if (i === 0 && last) jumps.push([last, vertex])
      vertices.push(vertex)
    })
  })
  const end = vertices.at(-1)
  if (!end || !(end.metres > 0)) return null
  const length = end.metres

  const at = (share: number): [number, number] => {
    const metres = Math.min(1, Math.max(0, share)) * length
    const i = firstAfter(vertices, metres)
    const [a, b] = [vertices[i - 1] as Vertex, vertices[i] as Vertex]
    const run = b.metres - a.metres
    const [lng, lat] = between(a.position, b.position, run > 0 ? (metres - a.metres) / run : 1)
    return [lng, lat]
  }
  const progress = (metres: number, side: 'before' | 'after') => {
    if (metres <= 0) return 0
    if (metres >= length) return 1
    let i = firstAfter(vertices, metres)
    if (side === 'after') while (vertices[i + 1] && (vertices[i] as Vertex).metres <= metres) i++
    const [a, b] = [vertices[i - 1] as Vertex, vertices[i] as Vertex]
    const run = b.metres - a.metres
    const t = run > 0 ? (metres - a.metres) / run : 1
    return (a.drawn + (b.drawn - a.drawn) * t) / end.drawn
  }

  return {
    length,
    coordinates: vertices.map(({ position }) => [position[0], position[1]]),
    at: (share) => {
      const places = [-2, -1, 0, 1, 2].map((k) => at(share + (k * PLACE_REACH) / 2))
      const mean = (axis: 0 | 1) => places.reduce((sum, p) => sum + p[axis], 0) / places.length
      return [mean(0), mean(1)]
    },
    bearing: (share) => {
      let [north, east] = [0, 0]
      for (let s = share - HEADING_BEHIND; s <= share + HEADING_AHEAD; s += HEADING_STEP) {
        const from = Math.min(1 - HEADING_STEP, Math.max(0, s))
        const [a, b] = [at(from), at(from + HEADING_STEP)]
        const [x, y] = [(b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]]
        const size = Math.hypot(x, y)
        if (size === 0) continue
        north += y / size
        east += x / size
      }
      return ((Math.atan2(east, north) * 180) / Math.PI + LOOK_BACK + 360) % 360
    },
    zoom: Math.max(FAR_ZOOM, ZOOM - Math.max(0, Math.log2(length / NEAR_METRES))),
    progress,
    gaps: jumps.map(([a, b]) => ({
      from: a.drawn / end.drawn,
      to: b.drawn / end.drawn,
      metres: a.metres,
    })),
  }
}

export const cameraAt = (path: VideoPath, share: number) => ({
  center: path.at(share),
  zoom: path.zoom,
  pitch: PITCH,
  bearing: path.bearing(share),
})

function lengthOf(line: readonly TrackPosition[]): number {
  let total = 0
  for (let i = 1; i < line.length; i++) {
    total += metresBetween(line[i - 1] as TrackPosition, line[i] as TrackPosition)
  }
  return total
}

/** The vertex at the end of the stretch that holds this distance. */
function firstAfter(vertices: readonly Vertex[], metres: number): number {
  let [low, high] = [1, vertices.length - 1]
  while (low < high) {
    const middle = (low + high) >> 1
    if ((vertices[middle] as Vertex).metres < metres) low = middle + 1
    else high = middle
  }
  return low
}

export interface Timing {
  fps: number
  seconds: number
  holdSeconds: number
}

export const frameCount = ({ fps, seconds }: Timing) => Math.round(fps * seconds)

/** The share of the line passed at a frame: it starts and ends slowly, and 1 is the hold. */
export function shareAt(frame: number, timing: Timing): number {
  const moving = frameCount(timing) - Math.round(timing.fps * timing.holdSeconds)
  const t = Math.min(1, Math.max(0, frame / Math.max(1, moving)))
  return t * t * (3 - 2 * t)
}
