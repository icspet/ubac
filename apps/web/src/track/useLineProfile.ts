import type { LineProfile, Trim } from '@ubac/map-engine/profile'
import type { TrackLines } from '@ubac/map-engine/track'
import { useCallback, useEffect, useRef, useState } from 'react'

export type ProfileRequest = { lines: TrackLines } | { id: number; trim: Trim }

export type ProfileReply =
  | { id: number; ok: true; profile: LineProfile; failed: boolean; coarse: boolean }
  | { id: number; ok: false }

/** What a profile was asked for. */
interface Asked {
  lines: TrackLines
  trim: Trim
}

interface State {
  profile: LineProfile | null
  /** The line and trim the profile answers. */
  of: Asked | null
  /** Some terrain data could not be fetched or decoded. */
  failed: boolean
  coarse: boolean
  /** Nothing could be computed at all. */
  broken: boolean
}

const EMPTY: State = { profile: null, of: null, failed: false, coarse: false, broken: false }

/** The figures and chart columns of a line, computed in a worker of its own. */
export function useLineProfile(lines: TrackLines, trim: Trim) {
  const worker = useRef<Worker | null>(null)
  const latest = useRef(0)
  const asked = useRef<Asked | null>(null)
  const [state, setState] = useState<State>(EMPTY)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const next = new Worker(new URL('./profile.worker.ts', import.meta.url), { type: 'module' })
    next.onmessage = ({ data }: MessageEvent<ProfileReply>) => {
      // An older trim finishing late.
      if (data.id !== latest.current) return
      setState(
        data.ok
          ? {
              profile: data.profile,
              of: asked.current,
              failed: data.failed,
              coarse: data.coarse,
              broken: false,
            }
          : { ...EMPTY, broken: true },
      )
    }
    next.onerror = (event) => {
      event.preventDefault()
      setState({ ...EMPTY, broken: true })
    }
    worker.current = next
    return () => {
      next.terminate()
      worker.current = null
      setState(EMPTY)
    }
  }, [])

  // One worker for the panel's life, so a line being drawn keeps the terrain already read.
  useEffect(() => {
    worker.current?.postMessage({ lines } satisfies ProfileRequest)
  }, [lines])

  // `attempt` is asked again for, not read.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    latest.current += 1
    asked.current = { lines, trim }
    worker.current?.postMessage({ id: latest.current, trim } satisfies ProfileRequest)
  }, [lines, trim, attempt])

  const retry = useCallback(() => setAttempt((n) => n + 1), [])
  // Figures of another line or trim, shown as these, could leave out the steepest part.
  const { of } = state
  const stale =
    of !== null && (of.lines !== lines || of.trim.start !== trim.start || of.trim.end !== trim.end)
  return { ...state, stale, retry }
}
