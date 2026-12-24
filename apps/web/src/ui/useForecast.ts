import {
  FORECAST_MODELS,
  type ForecastSeries,
  type ForecastSummary,
  parseForecast,
  parseRunTime,
  runTimeUrl,
  summarise,
} from '@ubac/map-engine'
import { useEffect, useState } from 'react'
import { privateFetch } from './privateFetch'

export type Forecast =
  | { status: 'loading' | 'failed' }
  | {
      status: 'ready'
      summary: ForecastSummary
      /** By model, as `FORECAST_MODELS`; undefined where it could not be read. */
      runs: (number | undefined)[]
      askedAt: number
    }

const TIMEOUT_MS = 10_000
/** The run time is not worth holding the forecast back. */
const RUN_TIMEOUT_MS = 4000
/** An answer is used again for the same rounded place this long, then asked for again. */
const KEEP_MS = 30 * 60_000

interface Answer {
  at: number
  series: ForecastSeries
  runs: (number | undefined)[]
}

/** By request. In memory only: nothing of the place is stored on the device. */
const kept = new Map<string, Answer>()

async function getJson(url: string, signal: AbortSignal, timeoutMs: number): Promise<unknown> {
  const response = await privateFetch(url, signal, timeoutMs)
  // Not the address: it says where the point is.
  if (!response.ok) throw new Error(`Open-Meteo answered HTTP ${response.status}`)
  return response.json()
}

async function ask(url: string, signal: AbortSignal): Promise<Answer> {
  const [series, ...runs] = await Promise.all([
    getJson(url, signal, TIMEOUT_MS).then(parseForecast),
    ...FORECAST_MODELS.map((model) =>
      getJson(runTimeUrl(model), signal, RUN_TIMEOUT_MS)
        .then((json) => parseRunTime(json, Date.now()))
        .catch((error): undefined => {
          if (!signal.aborted) console.warn(`Run time of ${model.name}:`, error)
        }),
    ),
  ])
  return { at: Date.now(), series, runs }
}

/** The forecast of a request, and a way to ask again after a failure. A newer request cancels. */
export function useForecast(url: string): [Forecast, () => void] {
  const [loaded, setLoaded] = useState<{ url: string; forecast: Forecast }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    void attempt
    const abort = new AbortController()
    let expiry: number | undefined
    const show = ({ at, series, runs }: Answer) => {
      const summary = summarise(series, Date.now())
      setLoaded({ url, forecast: { status: 'ready', summary, runs, askedAt: at } })
      // A card left open does not keep calling old hours "the next 24".
      expiry = window.setTimeout(() => setAttempt((n) => n + 1), at + KEEP_MS - Date.now())
    }
    const held = kept.get(url)
    if (held && Date.now() - held.at < KEEP_MS) show(held)
    else {
      ask(url, abort.signal)
        .then((answer) => {
          if (abort.signal.aborted) return
          kept.set(url, answer)
          show(answer)
        })
        .catch((error) => {
          if (abort.signal.aborted) return
          console.warn('Snow forecast:', error)
          setLoaded({ url, forecast: { status: 'failed' } })
        })
    }
    return () => {
      abort.abort()
      window.clearTimeout(expiry)
    }
  }, [url, attempt])

  const retry = () => {
    setLoaded(undefined)
    setAttempt((n) => n + 1)
  }
  return [loaded?.url === url ? loaded.forecast : { status: 'loading' }, retry]
}
