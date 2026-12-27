/**
 * What the figures and the charts of a line are made of. It takes a list of points per segment, so
 * it serves a GPX and a line drawn by hand alike. The terrain is read through the reader given:
 * the point card's, so the chart says the same degrees.
 */
import {
  lngLatToTilePixel,
  type PointAnswer,
  type PointReading,
  READOUT_ZOOM,
} from '../slope/point'

type Reading = Pick<PointReading, 'elevation'> & GroundReading

import { between, hasElevation, lineLength, metresBetween } from './line'
import { type Climb, climb, interpolateElevations } from './summary'
import { type GroundReading, type LineTerrain, terrainAlong } from './terrain'
import type { TrackLines, TrackPosition } from './track-layer'
import { trimLines } from './trim'
import { groundElevation } from './uphill'

export {
  FILE_ELEVATION_GAP,
  formatDistance,
  formatKm,
  steepestText,
  TERRAIN_ELEVATION_GAP,
  TERRAIN_FAILED,
  TERRAIN_GAP,
} from './format'
export { type LineTerrain, steepestColumn } from './terrain'

/** Under the 7 m of a DEM pixel at these latitudes, so a line does not step over one. */
export const SAMPLE_STEP = 5
/** 200 km at that step. A longer line takes longer steps. */
export const MAX_SAMPLES = 40_000
/** About one column for each pixel of the narrowest chart. */
export const CHART_COLUMNS = 240

/** The line's gradient is read this far to each side: about the ground the terrain slope covers. */
const GRADIENT_REACH = 15
/** Terrain elevations closer together than this may be of the same DEM pixel, and tell nothing. */
const MIN_TERRAIN_RUN = 10

/** A slope this steep is shown even when another point of its column has no data. */
export const PAINTED_FROM = 30

export interface Sample {
  /** Metres along the line. */
  distance: number
  lng: number
  lat: number
  /** Metres, when the line carries its own elevation there. */
  ele: number | undefined
  segment: number
}

export function sampleLines(lines: TrackLines, every = SAMPLE_STEP, max = MAX_SAMPLES) {
  const length = lineLength(lines)
  const step = Math.max(every, length / max)
  const samples: Sample[] = []
  let distance = 0
  lines.forEach((line, segment) => {
    if (line.length < 2) return
    const add = (p: TrackPosition, at: number) =>
      samples.push({ distance: at, lng: p[0], lat: p[1], ele: p[2], segment })
    add(line[0] as TrackPosition, distance)
    let next = step
    let along = 0
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1] as TrackPosition
      const b = line[i] as TrackPosition
      const span = metresBetween(a, b)
      for (; next < along + span; next += step) {
        add(between(a, b, (next - along) / span), distance + next)
      }
      along += span
    }
    distance += along
    add(line.at(-1) as TrackPosition, distance)
  })
  return { samples, length, step }
}

export interface ProfileColumn {
  /** The stretch of the line it stands for, in metres along it. */
  from: number
  to: number
  /** The sample it shows: the steepest, or one without data when that could hide a steep one. */
  distance: number
  lng: number
  lat: number
  segment: number
  /** Null is no data: never flat, never under 30°. */
  elevation: number | null
  slope: number | null
  /** Bearing the ground of `slope` falls towards. Null is no data, or ground with none. */
  aspect: number | null
  /**
   * Degrees of the line itself there, along the way it is drawn: under 0 it goes down. Null without
   * the elevations to tell.
   */
  gradient: number | null
  /** Part of the stretch has no data: it could be steeper than `slope` there. */
  incomplete: boolean
}

export interface LineSummary extends Climb {
  distance: number
}

export type ElevationSource = 'file' | 'terrain'

export interface KeyPoint {
  lng: number
  lat: number
  /** Null is no data. */
  elevation: number | null
  /** Metres along the line. */
  distance: number
}

export interface KeyPoints {
  start: KeyPoint | null
  end: KeyPoint | null
  /** Null where no elevation is known: they are of the known part only. */
  highest: KeyPoint | null
  lowest: KeyPoint | null
}

type Run = { lng: number; lat: number; elevation: number | undefined }[]

/** The points of the runs whose elevations give the summary, so that the two agree. */
function keyPoints(runs: Run[]): KeyPoints {
  let distance = 0
  const points = runs.flatMap((run) =>
    run.map(({ lng, lat, elevation }, i): KeyPoint => {
      const last = run[i - 1]
      if (last) distance += metresBetween([last.lng, last.lat], [lng, lat])
      return { lng, lat, elevation: elevation ?? null, distance }
    }),
  )
  let highest: KeyPoint | null = null
  let lowest: KeyPoint | null = null
  for (const point of points) {
    const { elevation } = point
    if (elevation === null) continue
    if (!highest || elevation > (highest.elevation as number)) highest = point
    if (!lowest || elevation < (lowest.elevation as number)) lowest = point
  }
  return { start: points[0] ?? null, end: points.at(-1) ?? null, highest, lowest }
}

export interface LineProfile {
  /** Length of the whole line, the range of the trim. */
  fullLength: number
  summary: LineSummary
  elevationSource: ElevationSource
  /** Metres between the points read. */
  step: number
  terrain: LineTerrain
  columns: ProfileColumn[]
  points: KeyPoints
  missingTerrain: boolean
  missingElevation: boolean
}

type ReadPoint = (
  lng: number,
  lat: number,
  signal?: AbortSignal,
) => Promise<Reading | Exclude<PointAnswer, PointReading>>

/** Reads every sample, one DEM tile after another, so each tile is decoded once. */
async function readSamples(samples: Sample[], read: ReadPoint, signal: AbortSignal) {
  const tiles = new Map<string, number[]>()
  samples.forEach(({ lng, lat }, i) => {
    const tile = lngLatToTilePixel(lng, lat, READOUT_ZOOM)?.tile
    const key = tile ? `${tile.x}/${tile.y}` : ''
    const list = tiles.get(key)
    if (list) list.push(i)
    else tiles.set(key, [i])
  })
  const readings = new Array<Reading | undefined>(samples.length)
  for (const list of tiles.values()) {
    for (const i of list) {
      signal.throwIfAborted()
      const { lng, lat } = samples[i] as Sample
      const answer = await read(lng, lat, signal)
      readings[i] = answer === 'failed' ? undefined : answer
    }
  }
  signal.throwIfAborted()
  return readings
}

/** The gradient of the line at a sample, from the samples around it in its segment. */
function gradientAt(
  samples: Sample[],
  i: number,
  elevationOf: (i: number) => number | undefined,
  minRun: number,
): number | null {
  const here = samples[i] as Sample
  const near = (k: number) =>
    samples[k]?.segment === here.segment &&
    Math.abs((samples[k] as Sample).distance - here.distance) <= GRADIENT_REACH
  let from = i
  while (near(from - 1)) from--
  let to = i
  while (near(to + 1)) to++
  // With steps longer than the reach, the samples next to it.
  if (from === i && samples[i - 1]?.segment === here.segment) from = i - 1
  if (to === i && samples[i + 1]?.segment === here.segment) to = i + 1
  if ((samples[to] as Sample).distance - (samples[from] as Sample).distance < minRun) return null
  // The straight line that fits them best: an elevation is that of one DEM pixel, about 7 m, so the
  // two ends alone would jump from one sample to the next. A hole is not read across.
  let [count, sumD, sumE, sumDD, sumDE] = [0, 0, 0, 0, 0]
  for (let k = from; k <= to; k++) {
    const e = groundElevation(elevationOf(k))
    if (e === undefined) return null
    const d = (samples[k] as Sample).distance - here.distance
    count++
    sumD += d
    sumE += e
    sumDD += d * d
    sumDE += d * e
  }
  const spread = count * sumDD - sumD * sumD
  if (!(spread > 0)) return null
  return (Math.atan((count * sumDE - sumD * sumE) / spread) * 180) / Math.PI
}

const known = (degrees: number | null | undefined) =>
  degrees === undefined || Number.isNaN(degrees) ? null : degrees

function columns(
  samples: Sample[],
  readings: (Reading | undefined)[],
  length: number,
  elevationOf: (i: number) => number | undefined,
  minRun: number,
): ProfileColumn[] {
  const count = Math.min(CHART_COLUMNS, samples.length)
  if (count === 0 || length <= 0) return []
  const out: ProfileColumn[] = []
  let first = 0
  for (let k = 0; k < count && first < samples.length; k++) {
    const to = ((k + 1) * length) / count
    let after = first
    while (
      after < samples.length &&
      (k === count - 1 || (samples[after] as Sample).distance < to)
    ) {
      after++
    }
    if (after === first) continue
    let steepest = -1
    let missing = -1
    let slope = -Infinity
    for (let i = first; i < after; i++) {
      const read = readings[i]?.slope ?? null
      if (read === null) missing = i
      else if (read > slope) {
        slope = read
        steepest = i
      }
    }
    const gap = missing >= 0 && slope < PAINTED_FROM
    const i = gap ? missing : steepest
    const { distance, lng, lat, segment } = samples[i] as Sample
    const from = (k * length) / count
    // A column with no sample of its own goes to the one before, in the same segment.
    const last = out.at(-1)
    if (last && last.segment === segment) last.to = from
    out.push({
      from,
      to,
      distance,
      lng,
      lat,
      segment,
      elevation: elevationOf(i) ?? null,
      slope: gap ? null : slope,
      aspect: gap ? null : known(readings[i]?.aspect),
      gradient: gradientAt(samples, i, elevationOf, minRun),
      incomplete: missing >= 0,
    })
    first = after
  }
  return out
}

export interface Trim {
  start: number
  end: number
}

/** Figures and chart columns of a line, trimmed. Rejects when `signal` aborts. */
export async function buildProfile(
  original: TrackLines,
  trim: Trim,
  read: ReadPoint,
  signal: AbortSignal,
): Promise<LineProfile> {
  // Decided on the whole line, so trimming never changes where the elevation comes from.
  const elevationSource: ElevationSource = hasElevation(original) ? 'file' : 'terrain'
  const filled = elevationSource === 'file' ? interpolateElevations(original) : original
  const lines = trimLines(filled, trim.start, trim.end)
  const { samples, length, step } = sampleLines(lines)
  const readings = await readSamples(samples, read, signal)
  const elevationOf = (i: number) =>
    elevationSource === 'file' ? samples[i]?.ele : readings[i]?.elevation

  // The file's own points give its climb; the terrain's is that of the samples.
  const runs: Run[] =
    elevationSource === 'file'
      ? lines.map((line) => line.map(([lng, lat, ele]) => ({ lng, lat, elevation: ele })))
      : lines.map(() => [])
  if (elevationSource === 'terrain') {
    samples.forEach(({ lng, lat, segment }, i) => {
      runs[segment]?.push({ lng, lat, elevation: elevationOf(i) })
    })
  }
  return {
    fullLength: lineLength(original),
    summary: { distance: length, ...climb(runs.map((run) => run.map((p) => p.elevation))) },
    elevationSource,
    step,
    terrain: terrainAlong(samples, readings),
    columns: columns(
      samples,
      readings,
      length,
      elevationOf,
      elevationSource === 'terrain' ? MIN_TERRAIN_RUN : 0,
    ),
    points: keyPoints(runs),
    missingTerrain: readings.some((r) => (r?.slope ?? null) === null),
    missingElevation: samples.some((_, i) => elevationOf(i) === undefined),
  }
}

/** The line with points added between its own, none further than `step` metres from the next. */
function densify(line: TrackPosition[], step: number): TrackPosition[] {
  const out = line.slice(0, 1)
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1] as TrackPosition
    const b = line[i] as TrackPosition
    const pieces = Math.ceil(metresBetween(a, b) / step)
    for (let k = 1; k < pieces; k++) out.push(between(a, b, k / pieces))
    out.push(b)
  }
  return out
}

/**
 * The points of a trimmed line without elevations, for a file to take away, read as the profile
 * reads it: its own points, which stay, and more between them, each with the terrain under it
 * where that is known. A line with its own elevations is written as it is, and needs none of this.
 */
export async function terrainSegments(
  original: TrackLines,
  trim: Trim,
  read: ReadPoint,
  signal: AbortSignal,
): Promise<TrackLines> {
  const lines = trimLines(original, trim.start, trim.end)
  const step = Math.max(SAMPLE_STEP, lineLength(lines) / MAX_SAMPLES)
  const segments = lines.map((line) => densify(line, step))
  const points = segments.flatMap((line, segment) =>
    line.map(([lng, lat]): Sample => ({ distance: 0, lng, lat, ele: undefined, segment })),
  )
  const readings = await readSamples(points, read, signal)
  let next = 0
  return segments.map((line) =>
    line.map(([lng, lat]): TrackPosition => {
      const elevation = readings[next++]?.elevation
      return elevation === undefined ? [lng, lat] : [lng, lat, elevation]
    }),
  )
}
