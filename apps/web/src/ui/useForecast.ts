import {
  FORECAST_MODELS,
  type ForecastSeries,
  type ForecastSummary,
  parseForecast,
  parseRunTime,
  recall,
  remember,
  runTimeUrl,
  sharedFor,
  summarise,
} from '@ubac/map-engine'
import { useEffect, useState } from 'react'
import { privateFetch } from './privateFetch'
import { whileVisible } from './whileVisible'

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
const PLACES_KEPT = 50
/** The run times are the same for every place, and a new run comes every few hours. */
const RUNS_KEEP_MS = 5 * 60_000

interface Answer {
  at: number
  series: ForecastSeries
  /** Arrives on its own: the forecast does not wait for it. */
  runs: Promise<(number | undefined)[]>
}

/** By request. In memory only: nothing of the place is stored on the device. */
const kept = new Map<string, Answer>()

async function getJson(url: string, signal: AbortSignal, timeoutMs: number): Promise<unknown> {
  // `no-store`: the browser's cache on disk would keep the address, with the place in it.
  const response = await privateFetch(url, signal, timeoutMs, { cache: 'no-store' })
  // Not the address: it says where the point is.
  if (!response.ok) throw new Error(`Open-Meteo answered HTTP ${response.status}`)
  return response.json()
}

/** Not cancelled with the card: the request says no place, and the kept answer needs it. */
const runTime = FORECAST_MODELS.map((model) =>
  sharedFor(RUNS_KEEP_MS, async () => {
    const json = await getJson(runTimeUrl(model), new AbortController().signal, RUN_TIMEOUT_MS)
    const time = parseRunTime(json, Date.now())
    // Thrown, so that it is asked for again and not shared.
    if (time === undefined) throw new Error('The answer has no run time')
    return time
  }),
)

const runTimes = () =>
  Promise.all(
    runTime.map((askRun, i) =>
      askRun().catch((error): undefined => {
        console.warn(`Run time of ${FORECAST_MODELS[i]?.name}:`, error)
      }),
    ),
  )

function keep(url: string, answer: Answer) {
  for (const [place, { at }] of kept) if (answer.at - at >= KEEP_MS) kept.delete(place)
  remember(kept, url, answer, PLACES_KEPT)
}

async function ask(url: string, signal: AbortSignal): Promise<Answer> {
  const runs = runTimes()
  const series = parseForecast(await getJson(url, signal, TIMEOUT_MS))
  return { at: Date.now(), series, runs }
}

/**
 * The forecast of a request, and a way to ask again after a failure. A newer request cancels. An
 * answer too old is taken off the card while it is asked for again, so that a card left open does
 * not keep calling old hours "the next 24".
 */
export function useForecast(url: string): [Forecast, () => void] {
  const [loaded, setLoaded] = useState<{ url: string; forecast: Forecast }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    void attempt
    const abort = new AbortController()
    let stop: (() => void) | undefined
    const show = ({ at, series, runs }: Answer) => {
      const summary = summarise(series, Date.now())
      const forecast: Forecast = { status: 'ready', summary, runs: [], askedAt: at }
      setLoaded({ url, forecast })
      runs.then((times) => {
        if (!abort.signal.aborted) setLoaded({ url, forecast: { ...forecast, runs: times } })
      })
      stop = whileVisible(() => {
        if (Date.now() - at < KEEP_MS) return
        setLoaded(undefined)
        setAttempt((n) => n + 1)
      })
    }
    const held = recall(kept, url)
    if (held && Date.now() - held.at < KEEP_MS) show(held)
    else {
      ask(url, abort.signal)
        .then((answer) => {
          if (abort.signal.aborted) return
          keep(url, answer)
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
      stop?.()
    }
  }, [url, attempt])

  const retry = () => {
    setLoaded(undefined)
    setAttempt((n) => n + 1)
  }
  return [loaded?.url === url ? loaded.forecast : { status: 'loading' }, retry]
}
