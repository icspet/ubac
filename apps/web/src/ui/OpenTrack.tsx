import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { OpenedTrack, ReadFailure } from '../track/trackCode'

export type TrackCode = typeof import('../track/trackCode')

export const OPEN_TRACK_ID = 'open-gpx'

/** None of these repeats anything from the file, not even its name. */
export const FAILURES: Record<ReadFailure, string> = {
  'not-gpx': 'This file is not a complete GPX.',
  'no-line': 'This GPX has no line in it. Waypoints alone are not drawn.',
  'too-large': 'This file is too large. The limit is 20 MB or 200,000 points.',
  unreadable: 'This file could not be opened.',
}

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

interface Props {
  onOpen: (track: OpenedTrack, code: TrackCode) => void
  failure: ReadFailure | null
  onFailure: (failure: ReadFailure | null) => void
}

/** The button, the drop target and what went wrong. The only part in the first load. */
export function OpenTrack({ onOpen, failure, onFailure }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const reading = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)

  const open = useCallback(
    async (file: File) => {
      // A newer file takes the place of one still being read.
      reading.current?.abort()
      const abort = new AbortController()
      reading.current = abort
      onFailure(null)
      setBusy(true)
      try {
        const code = await import('../track/trackCode')
        if (abort.signal.aborted) return
        const reply = await code.readTrack(file, abort.signal)
        if (abort.signal.aborted) return
        if (reply.ok) onOpen(reply.track, code)
        else onFailure(reply.reason)
      } catch {
        if (!abort.signal.aborted) onFailure('unreadable')
      }
      if (!abort.signal.aborted) setBusy(false)
    },
    [onOpen, onFailure],
  )

  useEffect(() => () => reading.current?.abort(), [])

  // Anywhere on the page: a file the browser is left to handle would replace the app with it.
  useEffect(() => {
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    }
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      const files = [...(event.dataTransfer?.files ?? [])]
      const file = files.find((f) => /\.gpx$/i.test(f.name)) ?? files[0]
      if (file) void open(file)
    }
    window.addEventListener('dragenter', over)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', over)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [open])

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Emptied, so the page keeps no hold of the file and the same one can be picked again.
    event.target.value = ''
    if (file) void open(file)
  }

  return (
    <>
      <button
        type="button"
        id={OPEN_TRACK_ID}
        className="open-track surface"
        aria-label="Open GPX"
        onClick={() => input.current?.click()}
      >
        <span className="open-track__verb">Open </span>GPX
      </button>
      {/* No `accept`: the iPhone file picker does not know the type and would grey out GPX. */}
      <input ref={input} type="file" hidden onChange={pick} />
      <div className="track-message">
        {busy && (
          <p className="track-message__card surface" role="status">
            Reading the file
          </p>
        )}
        {failure && (
          <div className="track-message__card surface" role="alert">
            <p>{FAILURES[failure]}</p>
            <button
              type="button"
              className="track-message__dismiss"
              onClick={() => onFailure(null)}
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </>
  )
}
