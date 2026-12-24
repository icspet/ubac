/**
 * Which published rows and problems apply at a point (spec 014). Nothing is calculated: a level is
 * always one the service published, and in doubt it is the highest that could apply
 * (constitution I).
 */
import {
  ASPECTS,
  type Aspect,
  type Bound,
  type Bulletin,
  type DangerLevel,
  type DangerRow,
  type Period,
  type Problem,
  type RegionRating,
} from './read'

/** A point this near a band, in metres, is also read as inside it. */
export const ELEVATION_MARGIN_M = 100
/** A point this near the limit of an aspect, in degrees, also counts as facing it. */
export const ASPECT_MARGIN_DEG = 10

/**
 * Why the level shown may not be the only reading: a treeline bound that no height can place, a
 * band limit within the margin, rows of different levels with no elevation, a height no row of the
 * period covers, a point whose own height is not known, a day summary that differs from the rows,
 * rows that cannot be read (the day's highest is given), or a row with no rating.
 */
export type Doubt =
  | 'no-height'
  | 'treeline'
  | 'near-bound'
  | 'no-bounds'
  | 'gap'
  | 'differs'
  | 'day-highest'
  | 'unrated'

export interface Band {
  lower: Bound | undefined
  upper: Bound | undefined
}

export interface PointPeriod {
  period: Period
  /** Undefined: the service gives no rating here. */
  level: DangerLevel | undefined
  /** The band of the row that gives the level, when they all share one. */
  band: Band | undefined
  doubts: Doubt[]
}

export interface PointInput {
  /** Undefined: there is no readable bulletin, only the day summary. */
  bulletin: Bulletin | undefined
  /** The region in the day summary. */
  rating: RegionRating | undefined
}

export interface AtPoint {
  /** Empty: nothing was published that can give a level. */
  periods: PointPeriod[]
  /** Null: there is no readable list. */
  problems: Problem[] | null
}

/** A treeline bound has no height here, so it never keeps a point out. */
const covers = ({ lower, upper }: Band, elevation: number, margin: number) =>
  !(typeof lower === 'number' && elevation < lower - margin) &&
  !(typeof upper === 'number' && elevation > upper + margin)

const highest = (rows: readonly DangerRow[]) =>
  Math.max(0, ...rows.map((row) => row.level ?? 0)) as DangerLevel | 0

function periodAt(
  rows: readonly DangerRow[],
  period: Period,
  elevation: number,
  dayMax: DangerLevel | undefined,
): PointPeriod {
  const own = rows.filter(
    (r) => period === 'all_day' || r.period === 'all_day' || r.period === period,
  )
  const exact = own.filter((r) => covers(r, elevation, 0))
  let found = own.filter((r) => covers(r, elevation, ELEVATION_MARGIN_M))
  const doubts: Doubt[] = []
  if (exact.length === 0) {
    // No row of this period holds this height: any of them, or another period's here, could.
    doubts.push('gap')
    found = [...new Set([...own, ...rows.filter((r) => covers(r, elevation, 0))])]
    if (found.length === 0) found = [...rows]
  } else {
    const near = (bound: Bound | undefined) =>
      typeof bound === 'number' && Math.abs(elevation - bound) <= ELEVATION_MARGIN_M
    const differ = new Set(found.map((r) => r.level)).size > 1
    if (differ && found.some((r) => near(r.lower) || near(r.upper))) doubts.push('near-bound')
    const open = found.filter((r) => r.lower === undefined && r.upper === undefined)
    if (new Set(open.map((r) => r.level)).size > 1) doubts.push('no-bounds')
  }
  if (found.some((r) => r.lower === 'treeline' || r.upper === 'treeline')) doubts.push('treeline')
  // With no height every row covers the point, so that the highest of them all is the level.
  if (Number.isNaN(elevation)) doubts.unshift('no-height')

  let level = highest(found) || undefined
  if (level !== undefined && found.some((r) => r.level === undefined)) doubts.push('unrated')
  const atLevel = level === undefined ? [] : found.filter((r) => r.level === level)
  const [first] = atLevel
  const one = atLevel.every((r) => r.lower === first?.lower && r.upper === first?.upper)
  let band =
    first && one && !Number.isNaN(elevation)
      ? { lower: first.lower, upper: first.upper }
      : undefined

  // The summary gives the highest of the day. If it and the rows disagree, nothing lower than it.
  if (dayMax !== undefined && dayMax !== highest(rows)) {
    doubts.push('differs')
    if (dayMax > (level ?? 0)) {
      level = dayMax
      band = undefined
    }
  }
  return { period, level, band, doubts }
}

const BEARING: Record<Aspect, number> = Object.fromEntries(
  ASPECTS.map((aspect, i) => [aspect, i * 45]),
) as Record<Aspect, number>

/** NaN, ground too flat to face anywhere, takes every problem. */
const faces = (aspects: readonly Aspect[] | undefined, bearing: number) =>
  !aspects ||
  Number.isNaN(bearing) ||
  aspects.some((aspect) => {
    const away = Math.abs(((bearing - BEARING[aspect] + 540) % 360) - 180)
    return away <= 180 / ASPECTS.length + ASPECT_MARGIN_DEG
  })

/** The published problems of this height and aspect, of any period. */
export const problemsAt = (problems: readonly Problem[], elevation: number, bearing: number) =>
  problems.filter((p) => covers(p, elevation, ELEVATION_MARGIN_M) && faces(p.aspects, bearing))

/**
 * `elevation` is NaN where the height of the point is not known. `aspect`: the bearing the ground
 * falls towards, NaN where it has none.
 */
export function atPoint(
  { bulletin, rating }: PointInput,
  elevation: number,
  aspect = Number.NaN,
): AtPoint {
  const rows = bulletin?.danger
  const dayMax = rating?.level
  let periods: PointPeriod[] = []
  if (rows) {
    const split = rows.some((r) => r.period !== 'all_day')
    periods = (split ? (['earlier', 'later'] as const) : (['all_day'] as const)).map((period) =>
      periodAt(rows, period, elevation, dayMax),
    )
  } else if (dayMax) {
    periods = [{ period: 'all_day', level: dayMax, band: undefined, doubts: ['day-highest'] }]
  }
  const problems = bulletin?.problems
  return { periods, problems: problems ? problemsAt(problems, elevation, aspect) : null }
}
