/**
 * What the point card shows of the bulletins of its regions (spec 014). The level is always there
 * when one was published, the highest first, and every way of not having one has its own words.
 */
import { type AtPoint, atPoint } from './at-point'
import { isLateInDay } from './day'
import { bandLabel, formatDay, formatValidity } from './format'
import { doubtText, NO_PROBLEM_HERE, problemsText } from './point-text'
import type { Bulletin, DangerLevel, RegionRating } from './read'

/** `level-only`: the service's file is not read (Switzerland and Liechtenstein). */
export type PointStatus = 'ready' | 'missing' | 'failed' | 'unreadable' | 'level-only'

export interface PointSource {
  region: string
  /** The name of the service that publishes it. */
  service: string
  status: PointStatus
  bulletin?: Bulletin
  /** The region in the day summary. */
  rating: RegionRating | undefined
}

/** The regions of one service that publish the same thing for the point. */
export interface PointGroup extends AtPoint {
  regions: string[]
  service: string
  status: PointStatus
  bulletin: Bulletin | undefined
  /** 0: no level. */
  highest: DangerLevel | 0
  expired: boolean
}

/** One level on the card, with everything needed to trust it (spec 007, FR-006). */
export interface PointRow {
  level: DangerLevel | undefined
  /** In place of a level that there is none of. */
  words?: string
  /** "Highest" where taken in doubt, and when of the day. */
  mark: string
  /** Until when it is valid, or the day it is of. */
  when: string
  /** The service, and why its bulletin is not the source of the level. */
  who: string
  expired: boolean
  /** Its service has another row: only the region tells them apart. */
  repeated: boolean
  group: PointGroup
}

export interface PointView {
  /** The highest first. */
  groups: PointGroup[]
  /** Empty: there is no level to show, and `words` says why. */
  rows: PointRow[]
  words: string
  /** A line beside the levels: what does not fit, a newer bulletin, a doubt or the band. */
  note: string
  problems: string
  /** Everything shown has expired. */
  expired: boolean
  /** Something did not arrive: it can be asked for again. */
  canRetry: boolean
}

export interface PointViewInput {
  sources: readonly PointSource[]
  /** The day summary: ready, not published, or not to be had. */
  summary: 'ready' | 'none' | 'error'
  /** The day of the summary, `YYYY-MM-DD`. */
  day: string
  /** NaN where the height of the point is not known. */
  elevation: number
  /** NaN where the ground faces nowhere. */
  aspect: number
  now: Date
}

export const NOT_ZERO_DANGER = 'Danger 1 is not zero danger.'
export const NEWER_MAY_BE_OUT = 'Expired. A newer one may be out'

export function statusWords(status: PointStatus, summary: PointViewInput['summary']): string {
  if (status === 'failed') return 'Bulletin did not load'
  if (status === 'unreadable') return 'Bulletin cannot be read'
  if (status === 'ready') return 'No danger rating'
  return summary === 'error' ? 'Bulletin did not load' : 'No bulletin for today'
}

type Dated = Pick<PointViewInput, 'day' | 'now'>

/** A level with no validity of its own is of the day, and late in the day that may be over. */
function whenAndWho(group: PointGroup, { day, now }: Dated) {
  const { service, status, bulletin, expired, highest } = group
  const until = bulletin?.validTo
  const late = !until && highest > 0 && isLateInDay(now)
  const about: Record<PointStatus, string> = {
    ready: until || highest === 0 ? '' : 'validity not given',
    'level-only': 'regional level',
    failed: 'did not load',
    unreadable: 'cannot be read',
    missing: 'no bulletin file',
  }
  const why = about[status] ? `${service}, ${about[status]}` : service
  let when = ''
  if (until) when = `${expired ? 'Expired' : 'Until'} ${formatValidity(until)}`
  else if (late) when = 'May have expired'
  else if (highest > 0) when = `Highest of ${formatDay(day)}`
  return { when, who: late ? `${formatDay(day)}, ${service}` : why }
}

/** When and who on one line. */
export function validityText(group: PointGroup, dated: Dated): string {
  const { when, who } = whenAndWho(group, dated)
  return when ? `${when}, ${who}` : who
}

function groupsOf({ sources, elevation, aspect, now }: PointViewInput): PointGroup[] {
  const groups = new Map<string, PointGroup>()
  for (const { region, service, status: given, bulletin, rating } of sources) {
    // Rows that cannot be read are never passed over in silence.
    const status = given === 'ready' && bulletin?.danger === null ? 'unreadable' : given
    const at = atPoint({ bulletin, rating }, elevation, aspect)
    const validTo = bulletin?.validTo
    const key = JSON.stringify([service, status, validTo, at, bulletin?.aspects])
    const same = groups.get(key)
    if (same) {
      same.regions.push(region)
      continue
    }
    groups.set(key, {
      ...at,
      regions: [region],
      service,
      status,
      bulletin,
      highest: Math.max(0, ...at.periods.map((p) => p.level ?? 0)) as DangerLevel | 0,
      expired: validTo !== undefined && validTo <= now,
    })
  }
  return [...groups.values()].sort((a, b) => b.highest - a.highest)
}

const PERIODS = { all_day: '', earlier: 'Earlier', later: 'Later' }

/** A level taken in doubt says so beside it. */
const marked = (label: string, doubted: boolean) =>
  doubted ? (label ? `${label}, highest` : 'Highest') : label

function problemsOf(groups: PointGroup[]): string {
  const [first, second] = groups
  if (!first) return ''
  if (!second) {
    if (first.bulletin) return problemsText(first.bulletin, first.problems)
    if (first.status === 'level-only') {
      return 'Only the level is given here. Read the official bulletin for the problems.'
    }
    return 'The problems cannot be shown here. The danger level still applies.'
  }
  const noneMatches = groups.every((g) => g.bulletin?.problems?.length && g.problems?.length === 0)
  if (noneMatches) return NO_PROBLEM_HERE
  return 'More than one bulletin applies here. Their problems are in the details.'
}

/** A row per service with two bulletins, or per time of day with one. */
function rowsOf([first, second]: PointGroup[], input: PointViewInput): PointRow[] {
  if (!first) return []
  const row = (group: PointGroup, level: DangerLevel | undefined, mark: string): PointRow => ({
    level,
    mark,
    ...whenAndWho(group, input),
    expired: group.expired,
    repeated: false,
    group,
  })
  if (second) {
    return [first, second].map((group) => ({
      ...row(
        group,
        group.highest || undefined,
        // Of two times of day only the higher is here.
        marked('', group.periods.length > 1 || group.periods.some((p) => p.doubts.length > 0)),
      ),
      repeated: first.service === second.service,
      ...(group.highest === 0 ? { words: statusWords(group.status, input.summary) } : {}),
    }))
  }
  return first.periods.map(({ period, level, doubts }) => ({
    ...row(first, level, marked(PERIODS[period], doubts.length > 0)),
    ...(level === undefined ? { words: 'No danger rating' } : {}),
  }))
}

function noteOf(groups: PointGroup[], rows: PointRow[]): string {
  const [first] = groups
  const more = groups.length - new Set(rows.map((r) => r.group)).size
  if (more > 0) return `${more} more in the details`
  if (rows.some((r) => r.expired)) return NEWER_MAY_BE_OUT
  const [only, another] = first?.periods ?? []
  const doubt = rows.length === 1 && !another ? only?.doubts[0] : undefined
  if (doubt) return doubtText(doubt)
  if (rows.some((r) => r.level === 1)) return NOT_ZERO_DANGER
  if (rows.length === 1 && only?.band) return bandLabel(only.band.lower, only.band.upper)
  return ''
}

export function pointView(input: PointViewInput): PointView {
  const groups = groupsOf(input)
  const { summary } = input
  const canRetry = groups.some(
    (g) =>
      g.status === 'failed' ||
      (summary === 'error' && (g.status === 'level-only' || g.status === 'missing')),
  )
  const view = { groups, canRetry, rows: [], words: '', note: '', problems: '' }
  const [first] = groups
  if (!first || first.highest === 0) {
    const status = first?.status ?? 'missing'
    const expired = first?.expired ?? false
    return {
      ...view,
      words: statusWords(status, summary),
      note: expired ? NEWER_MAY_BE_OUT : '',
      expired,
    }
  }
  const rows = rowsOf(groups, input)
  return {
    ...view,
    rows,
    note: noteOf(groups, rows),
    problems: problemsOf(groups),
    expired: rows.every((r) => r.expired),
  }
}
