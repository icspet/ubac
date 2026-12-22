import {
  type Bulletin,
  bulletinDay,
  nextDay,
  parseBulletin,
  parseSummary,
  type RegionRating,
  serviceFileUrl,
  summaryUrl,
} from '@ubac/map-engine'
import { useEffect, useState } from 'react'

/** `none`: the day is not published (a 404). */
export type Summary =
  | { status: 'loading' | 'none' | 'error' }
  | { status: 'ready'; regions: ReadonlyMap<string, RegionRating> }

const TIMEOUT_MS = 15_000
const CHECK_MS = 60_000
/** A tab left open asks again when it is looked at, once its answer is this old. */
const STALE_MS = 30 * 60_000

/** Nothing about the user is sent: no cookies, no referrer. Undefined: not published. */
async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-cache',
  })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`Cannot load ${url}: HTTP ${response.status}`)
  return response.json()
}

async function loadSummary(day: string, signal: AbortSignal): Promise<Summary> {
  try {
    const file = await getJson(summaryUrl(day), signal)
    return file === undefined
      ? { status: 'none' }
      : { status: 'ready', regions: parseSummary(file) }
  } catch (error) {
    if (!signal.aborted) console.warn(`Avalanche ratings of ${day}:`, error)
    return { status: 'error' }
  }
}

/**
 * The ratings of today and tomorrow, asked for while the view is on. Asks again when the day
 * changes with the app open, or when the tab comes back after a while.
 */
export function useSummaries() {
  const [today, setToday] = useState(() => bulletinDay(new Date()))
  const [asked, setAsked] = useState(() => Date.now())
  const [now, setNow] = useState(() => new Date())
  const [loaded, setLoaded] = useState<{ day: string; today: Summary; tomorrow: Summary }>()

  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return
      setNow(new Date())
      setToday(bulletinDay(new Date()))
      setAsked((at) => (Date.now() - at > STALE_MS ? Date.now() : at))
    }
    const timer = window.setInterval(check, CHECK_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  useEffect(() => {
    void asked
    const abort = new AbortController()
    Promise.all([loadSummary(today, abort.signal), loadSummary(nextDay(today), abort.signal)]).then(
      ([now, next]) => {
        if (!abort.signal.aborted) setLoaded({ day: today, today: now, tomorrow: next })
      },
    )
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
  { status: 'loading' | 'missing' | 'error' } | { status: 'ready'; bulletin: Bulletin }

/** One service's file is asked for once and shared between its regions. */
const files = new Map<string, { at: number; file: Promise<unknown> }>()

function serviceFile(day: string, service: string, since: number): Promise<unknown> {
  const url = serviceFileUrl(day, service)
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
    serviceFile(day, service, since)
      .then((file): Detail => {
        const bulletin = file === undefined ? undefined : parseBulletin(file, region, day)
        return bulletin ? { status: 'ready', bulletin } : { status: 'missing' }
      })
      .catch((error): Detail => {
        console.warn(`Avalanche bulletin of ${region}:`, error)
        return { status: 'error' }
      })
      .then((detail) => {
        if (live) setLoaded({ key, detail })
      })
    return () => {
      live = false
    }
  }, [day, region, service, key, since])

  return loaded?.key === key ? loaded.detail : ({ status: 'loading' } as Detail)
}
