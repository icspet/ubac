/**
 * What the point card shows of the bulletins of its regions (spec 014). The level is always there
 * when one was published, the highest first, and every way of not having one has its own words.
 */
import { type AtPoint, atPoint, type PointPeriod } from './at-point'
import { bandLabel, formatValidity } from './format'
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

export interface PointRow {
  level: DangerLevel | undefined
  /** When of the day, or which service. */
  label: string
  /** In place of a level that there is none of. */
  words?: string
}

export interface PointView {
  /** The highest first. */
  groups: PointGroup[]
  /** Empty: there is no level to show, and `words` says why. */
  rows: PointRow[]
  words: string
  /** Under a single level: the doubt about it, or the band it applies to. */
  detail: string
  /** Validity and service. */
  meta: string
  problems: string
  expired: boolean
  /** Something did not arrive: it can be asked for again. */
  canRetry: boolean
}

export interface PointViewInput {
  sources: readonly PointSource[]
  /** The day summary: ready, not published, or not to be had. */
  summary: 'ready' | 'none' | 'error'
  elevation: number
  /** NaN where the ground faces nowhere. */
  aspect: number
  now: Date
}

export const NOT_ZERO_DANGER = 'Danger 1 is not zero danger.'

export function statusWords(status: PointStatus, summary: PointViewInput['summary']): string {
  if (status === 'failed') return 'Bulletin did not load'
  if (status === 'unreadable') return 'Bulletin cannot be read'
  if (status === 'ready') return 'No danger rating'
  return summary === 'error' ? 'Bulletin did not load' : 'No bulletin for today'
}

export function validityText(group: PointGroup, summary: PointViewInput['summary']): string {
  const { service, status, bulletin, expired } = group
  const until = bulletin?.validTo
  if (until && expired) return `Expired ${formatValidity(until)}, ${service}`
  if (status === 'level-only') return `Regional level only, ${service}`
  if (status === 'failed') return `Did not load: ${service}`
  if (status === 'unreadable') return `Cannot be read: ${service}`
  if (status === 'missing') return `${statusWords(status, summary)}: ${service}`
  if (!until) return `Validity not given, ${service}`
  return `Until ${formatValidity(until)}, ${service}`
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
      expired: validTo !== undefined && validTo < now,
    })
  }
  return [...groups.values()].sort((a, b) => b.highest - a.highest)
}

const PERIODS = { all_day: '', earlier: 'Earlier', later: 'Later' }

/** A level taken in doubt says so beside it, where there is room for nothing else. */
const marked = (label: string, doubted: boolean) =>
  doubted ? (label ? `${label}, highest` : 'Highest') : label

const periodRow = ({ period, level, doubts }: PointPeriod): PointRow => ({
  level,
  label: marked(PERIODS[period], doubts.length > 0),
  ...(level === undefined ? { words: 'No danger rating' } : {}),
})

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

export function pointView(input: PointViewInput): PointView {
  const groups = groupsOf(input)
  const { summary } = input
  const canRetry = groups.some(
    (g) =>
      g.status === 'failed' ||
      (summary === 'error' && (g.status === 'level-only' || g.status === 'missing')),
  )
  const view = { groups, canRetry, rows: [], words: '', detail: '', meta: '', problems: '' }
  const [first, second] = groups
  if (!first || first.highest === 0) {
    const status = first?.status ?? 'missing'
    return { ...view, words: statusWords(status, summary), expired: first?.expired ?? false }
  }

  let rows: PointRow[]
  let detail = ''
  if (second) {
    rows = [first, second].map((g) => ({
      level: g.highest || undefined,
      label: g.periods.length > 1 ? `${g.service}, highest` : g.service,
      ...(g.highest === 0 ? { words: statusWords(g.status, summary) } : {}),
    }))
  } else if (first.periods.length > 1) {
    rows = first.periods.map(periodRow)
  } else {
    const [only] = first.periods as [PointPeriod]
    rows = [{ level: only.level, label: marked('', only.doubts.length > 0) }]
    const [doubt] = only.doubts
    if (doubt) detail = doubtText(doubt)
    else if (only.level === 1) detail = NOT_ZERO_DANGER
    else if (only.band) detail = bandLabel(only.band.lower, only.band.upper)
  }
  const more = groups.length - rows.length
  const meta = validityText(first, summary)
  return {
    ...view,
    rows,
    detail,
    meta: second && more > 0 ? `${more} more in the details. ${meta}` : meta,
    problems: problemsOf(groups),
    expired: first.expired,
  }
}
