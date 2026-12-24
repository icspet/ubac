/**
 * Reads what the avalanche services publish: the day summary of avalanche.report
 * (`maxDangerRatings`) and one service's CAAML bulletin. Every value is checked against the
 * official lists. What cannot be read is left out as unknown, never guessed (constitution I).
 */

export type DangerLevel = 1 | 2 | 3 | 4 | 5

export const DANGER_WORDS: Record<DangerLevel, string> = {
  1: 'Low',
  2: 'Moderate',
  3: 'Considerable',
  4: 'High',
  5: 'Very high',
}

const CAAML_LEVELS: Record<string, DangerLevel | 'none'> = {
  low: 1,
  moderate: 2,
  considerable: 3,
  high: 4,
  very_high: 5,
  no_rating: 'none',
  no_snow: 'none',
}

export const NO_DISTINCT_PROBLEM = 'No distinct avalanche problem'

/** EAWS problem names. CAAML's older `favourable_situation` is what EAWS now calls the last one. */
const PROBLEMS: Record<string, string> = {
  new_snow: 'New snow',
  wind_slab: 'Wind slab',
  persistent_weak_layers: 'Persistent weak layers',
  wet_snow: 'Wet snow',
  gliding_snow: 'Gliding snow',
  cornices: 'Cornices',
  no_distinct_avalanche_problem: NO_DISTINCT_PROBLEM,
  favourable_situation: NO_DISTINCT_PROBLEM,
}

export const ASPECTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
export type Aspect = (typeof ASPECTS)[number]

export type Period = 'all_day' | 'earlier' | 'later'
export type Bound = number | 'treeline'

interface Band {
  lower: Bound | undefined
  upper: Bound | undefined
  period: Period
}

export interface DangerRow extends Band {
  /** Undefined: the service gives no rating for this row. */
  level: DangerLevel | undefined
}

export interface Problem extends Band {
  name: string
  /** Undefined: not given. */
  aspects: Aspect[] | undefined
}

export interface Bulletin {
  source: { name: string | undefined; url: string | undefined }
  validFrom: Date | undefined
  validTo: Date | undefined
  /** Null: no rows, or one that cannot be read, so none is shown. */
  danger: DangerRow[] | null
  /** Empty: the service lists none. Null: one cannot be read, so none is shown. */
  problems: Problem[] | null
  /** Prone aspects for the whole region (Météo-France). Undefined: not given. Null: unreadable. */
  aspects: Aspect[] | null | undefined
}

export interface RegionRating {
  /** The highest of the day. Undefined: no bulletin. */
  level: DangerLevel | undefined
  /** `high`, `low`, `am`, `pm` and their pairs, as published. */
  variants: Record<string, DangerLevel>
}

type Json = Record<string, unknown>

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isLevel = (value: unknown): value is DangerLevel =>
  value === 1 || value === 2 || value === 3 || value === 4 || value === 5

export function parseSummary(file: unknown): Map<string, RegionRating> {
  const ratings = isObject(file) ? file.maxDangerRatings : undefined
  if (!isObject(ratings)) throw new Error('Cannot read the day ratings: no maxDangerRatings')
  const regions = new Map<string, RegionRating>()
  const broken = new Set<string>()
  const maxima = new Map<string, DangerLevel>()
  for (const [key, value] of Object.entries(ratings)) {
    const [id = '', ...suffix] = key.split(':')
    const region = regions.get(id) ?? { level: undefined, variants: {} }
    regions.set(id, region)
    // 0 is the summary's "no rating".
    if (value === 0) continue
    if (!isLevel(value)) broken.add(id)
    else if (suffix.length === 0) maxima.set(id, value)
    else region.variants[suffix.join(':')] = value
  }
  for (const [id, region] of regions) {
    const max = maxima.get(id)
    if (max === undefined || broken.has(id)) continue
    region.level = Math.max(max, ...Object.values(region.variants)) as DangerLevel
  }
  return regions
}

/** Throws on a value that is there but is not a bound. */
function bound(value: unknown): Bound | undefined {
  if (value === undefined) return undefined
  if (value === 'treeline') return value
  const metres = typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : value
  if (typeof metres === 'number' && Number.isInteger(metres) && metres >= 0) return metres
  throw new Error('unreadable bound')
}

function band(item: Json): Band {
  const period = item.validTimePeriod ?? 'all_day'
  if (period !== 'all_day' && period !== 'earlier' && period !== 'later') {
    throw new Error('unreadable period')
  }
  if (item.elevation === undefined) return { lower: undefined, upper: undefined, period }
  if (!isObject(item.elevation)) throw new Error('unreadable elevation')
  const lower = bound(item.elevation.lowerBound)
  const upper = bound(item.elevation.upperBound)
  if (lower === undefined && upper === undefined) throw new Error('empty elevation')
  if (typeof lower === 'number' && typeof upper === 'number' && lower > upper) {
    throw new Error('bounds the wrong way round')
  }
  return { lower, upper, period }
}

function aspectList(value: unknown): Aspect[] | undefined {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || !value.every((a) => ASPECTS.includes(a))) {
    throw new Error('unreadable aspects')
  }
  // In compass order, so that they read the same for every service.
  const given = ASPECTS.filter((a) => value.includes(a))
  return given.length > 0 ? given : undefined
}

/** All of them, or null: a list with a hole could read lower than what was published. */
function all<T>(list: unknown, read: (item: Json) => T): T[] | null {
  if (!Array.isArray(list)) return null
  try {
    return list.map((item) => {
      if (!isObject(item)) throw new Error('not an object')
      return read(item)
    })
  } catch {
    return null
  }
}

function dangerRow(item: Json): DangerRow {
  const word = typeof item.mainValue === 'string' ? CAAML_LEVELS[item.mainValue] : undefined
  if (word === undefined) throw new Error('unknown danger')
  return { level: word === 'none' ? undefined : word, ...band(item) }
}

function problem(item: Json): Problem {
  const name = typeof item.problemType === 'string' ? PROBLEMS[item.problemType] : undefined
  if (!name) throw new Error('unknown problem')
  return { name, aspects: aspectList(item.aspects), ...band(item) }
}

/** Some services leave out the time zone: read in the device's, the hour could be wrong. */
const date = (value: unknown) => {
  const zoned = typeof value === 'string' && /T.*(Z|[+-]\d\d:?\d\d)$/.test(value)
  const parsed = zoned ? new Date(value) : undefined
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed : undefined
}

const webUrl = (value: unknown) =>
  typeof value === 'string' && /^https?:\/\//.test(value) ? value : undefined

const validTime = (bulletin: Json) => {
  const valid: Json = isObject(bulletin.validTime) ? bulletin.validTime : {}
  return { validFrom: date(valid.startTime), validTo: date(valid.endTime) }
}

/**
 * The bulletin that names `region`, or undefined when none does. A file can hold those of two days
 * (METEOMONT): then it is the one valid at noon of `day`. Throws when that leaves more than one.
 */
export function parseBulletin(file: unknown, region: string, day: string): Bulletin | undefined {
  const bulletins = isObject(file) ? file.bulletins : undefined
  if (!Array.isArray(bulletins)) throw new Error(`Cannot read the bulletin of ${region}`)
  const mine = bulletins.filter(
    (b): b is Json =>
      isObject(b) &&
      Array.isArray(b.regions) &&
      b.regions.some((r) => isObject(r) && r.regionID === region),
  )
  const noon = new Date(`${day}T11:00:00Z`)
  const ofDay = mine.filter((b) => {
    const { validFrom, validTo } = validTime(b)
    return validFrom && validTo && validFrom <= noon && noon < validTo
  })
  const [found, second] = mine.length > 1 ? ofDay : mine
  if (second) throw new Error(`More than one bulletin of ${region} on ${day}`)
  if (!found) return undefined
  const source = isObject(found.source) ? found.source.provider : undefined
  const provider: Json = isObject(source) ? source : {}
  const danger = all(found.dangerRatings, dangerRow)
  const custom = isObject(found.customData) ? found.customData.MeteoFrance : undefined
  const prone = isObject(custom) ? custom.avalancheProneLocation : undefined
  let aspects: Aspect[] | null | undefined
  try {
    if (prone !== undefined && !isObject(prone)) aspects = null
    else aspects = aspectList(prone?.aspects)
  } catch {
    aspects = null
  }
  return {
    source: {
      name: typeof provider.name === 'string' ? provider.name : undefined,
      url: webUrl(provider.website),
    },
    ...validTime(found),
    danger: danger && danger.length > 0 ? danger : null,
    problems: found.avalancheProblems === undefined ? [] : all(found.avalancheProblems, problem),
    aspects,
  }
}
