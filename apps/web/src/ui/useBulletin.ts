import {
  type Bulletin,
  bulletinDay,
  hasReadableFile,
  inForce,
  nextDay,
  openRegions,
  parseBulletin,
  parseSummary,
  REGIONS_URL,
  type RegionArchive,
  type RegionRating,
  regionsAt,
  serviceFileUrl,
  serviceOf,
  shouldAskAfterEnd,
  summaryUrl,
} from '@ubac/map-engine'
import { useCallback, useEffect, useState } from 'react'
import { privateFetch } from './privateFetch'
import { whileVisible } from './whileVisible'

/** `none`: the day is not published (a 404). */
export type Summary =
  | { status: 'loading' | 'none' | 'error' }
  | { status: 'ready'; regions: ReadonlyMap<string, RegionRating> }

const TIMEOUT_MS = 15_000
/** A tab left open asks again when it is looked at, once its answer is this old. */
const STALE_MS = 30 * 60_000

/** Undefined: not published. */
async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await privateFetch(url, signal, TIMEOUT_MS, { cache: 'no-cache' })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`Cannot load ${url}: HTTP ${response.status}`)
  return response.json()
}

async function loadSummary(day: string, file: Promise<unknown>, signal?: AbortSignal) {
  try {
    const found = await file
    return (
      found === undefined ? { status: 'none' } : { status: 'ready', regions: parseSummary(found) }
    ) as Summary
  } catch (error) {
    if (!signal?.aborted) console.warn(`Avalanche ratings of ${day}:`, error)
    return { status: 'error' } as Summary
  }
}

/**
 * The day, and when its files were asked for: again when the day changes with the app open, or
 * when the tab comes back after a while.
 */
function useBulletinClock() {
  const [today, setToday] = useState(() => bulletinDay(new Date()))
  const [asked, setAsked] = useState(() => Date.now())
  const [now, setNow] = useState(() => new Date())

  useEffect(
    () =>
      whileVisible(() => {
        setNow(new Date())
        setToday(bulletinDay(new Date()))
        setAsked((at) => (Date.now() - at > STALE_MS ? Date.now() : at))
      }),
    [],
  )

  // Later than the last time even on a clock that has not moved, so that it does ask.
  const askAgain = useCallback(() => setAsked((at) => Math.max(Date.now(), at + 1)), [])
  return { today, asked, now, askAgain }
}

/** The ratings of today and tomorrow, asked for while the view is on. */
export function useSummaries() {
  const { today, asked, now } = useBulletinClock()
  const [loaded, setLoaded] = useState<{ day: string; today: Summary; tomorrow: Summary }>()

  useEffect(() => {
    void asked
    const abort = new AbortController()
    const load = (day: string) =>
      loadSummary(day, getJson(summaryUrl(day), abort.signal), abort.signal)
    Promise.all([load(today), load(nextDay(today))]).then(([now, next]) => {
      if (!abort.signal.aborted) setLoaded({ day: today, today: now, tomorrow: next })
    })
    return () => abort.abort()
  }, [today, asked])

  const current = loaded?.day === today ? loaded : undefined
  return {
    /** The time of the last check, a minute old at most. */
    now,
    /** When these answers were asked for. What is older has to be asked for again. */
    asked,
    today,
    tomorrow: nextDay(today),
    todaySummary: current?.today ?? ({ status: 'loading' } as Summary),
    tomorrowSummary: current?.tomorrow ?? ({ status: 'loading' } as Summary),
  }
}

/** `missing`: the service's file is not there, or does not name the region. */
export type Detail =
  | { status: 'loading' | 'missing' }
  /** `unreadable`: it arrived and cannot be read. Otherwise it did not arrive. */
  | { status: 'error'; unreadable: boolean }
  | { status: 'ready'; bulletin: Bulletin }

/** A day's file is asked for once and shared between its regions. */
const files = new Map<string, { at: number; file: Promise<unknown> }>()

function dayFile(url: string, since: number): Promise<unknown> {
  const kept = files.get(url)
  if (kept && kept.at >= since) return kept.file
  const entry = { at: Date.now(), file: getJson(url, new AbortController().signal) }
  files.set(url, entry)
  // A failed or missing file is asked for again next time.
  const forget = () => {
    if (files.get(url) === entry) files.delete(url)
  }
  entry.file.then((found) => found === undefined && forget(), forget)
  return entry.file
}

async function loadDetail(
  day: string,
  region: string,
  service: string,
  since: number,
): Promise<Detail> {
  const failed = (error: unknown, unreadable: boolean): Detail => {
    console.warn(`Avalanche bulletin of ${region}:`, error)
    return { status: 'error', unreadable }
  }
  let file: unknown
  try {
    file = await dayFile(serviceFileUrl(day, service), since)
  } catch (error) {
    // A SyntaxError is a file that arrived and is not JSON.
    return failed(error, error instanceof SyntaxError)
  }
  try {
    const bulletin = file === undefined ? undefined : parseBulletin(file, region, day)
    return bulletin ? { status: 'ready', bulletin } : { status: 'missing' }
  } catch (error) {
    return failed(error, true)
  }
}

/**
 * The bulletin of a region, or nothing to read when `service` is undefined. It is asked for again
 * when `since` changes, also with the card open.
 */
export function useDetail(day: string, region: string, service: string | undefined, since: number) {
  const [loaded, setLoaded] = useState<{ key: string; detail: Detail }>()
  const key = `${day} ${region}`

  useEffect(() => {
    if (!service) return
    let live = true
    loadDetail(day, region, service, since).then((detail) => {
      if (live) setLoaded({ key, detail })
    })
    return () => {
      live = false
    }
  }, [day, region, service, key, since])

  return loaded?.key === key ? loaded.detail : ({ status: 'loading' } as Detail)
}

export interface PointRegion {
  region: string
  service: string | undefined
  /** Undefined: its file is not read (Switzerland, Liechtenstein): the day summary only. */
  detail: Detail | undefined
  /** The summary of the next day, where its bulletin is the one in force. */
  summary?: Summary
}

export type PointBulletin =
  | { status: 'loading' | 'failed' | 'outside' }
  | { status: 'ready'; summary: Summary; regions: PointRegion[] }

/** The shapes of the regions, opened on the first point and again once old or after a failure. */
let shapes: { at: number; archive: RegionArchive } | undefined

async function regionsOfPoint(lng: number, lat: number, day: string, signal: AbortSignal) {
  if (!shapes || Date.now() - shapes.at > STALE_MS) {
    const request = (url: string, signal: AbortSignal, init: RequestInit) =>
      privateFetch(url, signal, TIMEOUT_MS, init)
    shapes = { at: Date.now(), archive: openRegions(REGIONS_URL, request) }
  }
  const { archive } = shapes
  try {
    return await regionsAt(archive, lng, lat, day, signal)
  } catch (error) {
    // Also when the card was closed: PMTiles would keep the aborted header as a failure.
    if (shapes?.archive === archive) shapes = undefined
    throw error
  }
}

/**
 * The bulletin of a region at a point: today's, or once it has expired, or where it is not to be
 * had, the next day's if that one is in force by now. Many services publish it in the afternoon, to start when today's ends.
 */
async function loadRegion(
  region: string,
  day: string,
  since: number,
  signal: AbortSignal,
): Promise<PointRegion> {
  const service = serviceOf(region)
  if (!service || !hasReadableFile(service)) return { region, service, detail: undefined }
  const detail = await loadDetail(day, region, service, since)
  const until = detail.status === 'ready' ? detail.bulletin.validTo : undefined
  // One with no end given stays: nothing says it is over.
  if (detail.status === 'ready' && (!until || until > new Date())) {
    return { region, service, detail }
  }
  const next = nextDay(day)
  const newer = await loadDetail(next, region, service, since)
  if (newer.status !== 'ready' || !inForce(newer.bulletin, new Date())) {
    return { region, service, detail }
  }
  const summary = await loadSummary(next, dayFile(summaryUrl(next), since), signal)
  return { region, service, detail: newer, summary }
}

async function loadPoint(
  { lat, lng }: { lat: number; lng: number },
  day: string,
  since: number,
  signal: AbortSignal,
): Promise<PointBulletin> {
  const found = await regionsOfPoint(lng, lat, day, signal)
  if (found.length === 0) return { status: 'outside' }
  const [summary, regions] = await Promise.all([
    loadSummary(day, dayFile(summaryUrl(day), since), signal),
    Promise.all(found.map((region) => loadRegion(region, day, since, signal))),
  ])
  return { status: 'ready', summary, regions }
}

/** When the bulletins on the card end. */
function endsOf(bulletin: PointBulletin): Date[] {
  if (bulletin.status !== 'ready') return []
  return bulletin.regions.flatMap(({ detail }) => {
    const until = detail?.status === 'ready' ? detail.bulletin.validTo : undefined
    return until ? [until] : []
  })
}

/**
 * The bulletin in force where a point is (spec 014), with the time of the last check and a way to
 * ask again. The point goes nowhere: what is asked for is the tile of the shapes that holds it,
 * and the same public files as the avalanche view reads.
 */
export function usePointBulletin(point: { lat: number; lng: number }) {
  const { today, asked, now, askAgain } = useBulletinClock()
  const [loaded, setLoaded] = useState<{ key: string; at: number; bulletin: PointBulletin }>()
  const { lat, lng } = point
  const key = `${today} ${lat},${lng}`

  useEffect(() => {
    const abort = new AbortController()
    const at = Date.now()
    loadPoint({ lat, lng }, today, asked, abort.signal)
      .catch((error): PointBulletin => {
        if (!abort.signal.aborted) console.warn('Avalanche bulletin of the point:', error)
        return { status: 'failed' }
      })
      .then((bulletin) => {
        if (!abort.signal.aborted) setLoaded({ key, at, bulletin })
      })
    return () => abort.abort()
  }, [lat, lng, today, asked, key])

  // One that has ended with the card open is asked for again: the next one may be in force.
  const due = loaded?.key === key && shouldAskAfterEnd(endsOf(loaded.bulletin), loaded.at, now)
  const askedAt = due ? loaded.at : 0
  useEffect(() => {
    if (askedAt) askAgain()
  }, [askedAt, askAgain])

  const retry = () => {
    setLoaded(undefined)
    askAgain()
  }
  const bulletin = loaded?.key === key ? loaded.bulletin : ({ status: 'loading' } as PointBulletin)
  return { key, today, bulletin, now, retry }
}
