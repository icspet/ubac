import { sharedFor } from '@ubac/map-engine'
import {
  currentStations,
  readNivoInWorker,
  STATION_SOURCES,
  type Station,
  type StationSourceId,
} from '@ubac/map-engine/stations'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { privateFetch } from './privateFetch'
import { whileVisible } from './whileVisible'

/** An answer is used again this long, then asked for again. */
const KEEP_MS = 30 * 60_000
const TIMEOUT_MS = 15_000

// Not cancelled when the view is left: the request is the same for everyone, and the answer is kept.
const get = (url: string) =>
  privateFetch(url, new AbortController().signal, TIMEOUT_MS, { cache: 'no-cache' })

/** In memory only, one answer a source. A failure is not kept. */
const sources = STATION_SOURCES.map((source) => ({
  ...source,
  ask: sharedFor(KEEP_MS, () => source.load({ get, readNivo: readNivoInWorker }, Date.now())),
}))

type Answer = { stations: Station[] } | { failedAt: number }

/**
 * The stations of every source, less the readings that have got too old. It looks again every
 * minute: a source is asked again once its answer is too old.
 */
export function useStations() {
  const [answers, setAnswers] = useState<Partial<Record<StationSourceId, Answer>>>({})
  const [now, setNow] = useState(() => Date.now())
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    void attempt
    let left = false
    /** When each source last failed, so that it is not asked every minute. */
    const failed = new Map<StationSourceId, number>()
    const put = (id: StationSourceId, answer: Answer) =>
      setAnswers((held) => {
        const before = held[id]
        const same =
          before &&
          'stations' in before &&
          'stations' in answer &&
          before.stations === answer.stations
        return same ? held : { ...held, [id]: answer }
      })
    const look = () => {
      setNow(Date.now())
      for (const { id, ask } of sources) {
        if (Date.now() - (failed.get(id) ?? -KEEP_MS) < KEEP_MS) continue
        ask().then(
          (stations) => {
            if (!left) put(id, { stations })
          },
          (error) => {
            if (left) return
            console.warn(`Snow stations of ${id}:`, error)
            failed.set(id, Date.now())
            put(id, { failedAt: Date.now() })
          },
        )
      }
    }
    look()
    const stop = whileVisible(look)
    return () => {
      left = true
      stop()
    }
  }, [attempt])

  const retry = useCallback(() => {
    // The ones that failed are loading again.
    setAnswers((held) =>
      Object.fromEntries(Object.entries(held).filter(([, answer]) => 'stations' in answer)),
    )
    setAttempt((n) => n + 1)
  }, [])

  const stations = useMemo(
    () =>
      currentStations(
        Object.values(answers).flatMap((answer) => ('stations' in answer ? answer.stations : [])),
        now,
      ),
    [answers, now],
  )
  const failed = sources.filter(({ id }) => {
    const answer = answers[id]
    return answer && 'failedAt' in answer
  })
  return {
    stations,
    now,
    loading: sources.some(({ id }) => !answers[id]),
    failed: failed.map((source) => source.name),
    allFailed: failed.length === sources.length,
    retry,
  }
}
