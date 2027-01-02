import { type ChangeEvent, useCallback, useEffect, useRef, useState } from 'react'
import type { OpenedTrack, ReadFailure } from '../track/trackCode'
import { Icon } from './Icon'
import { linkOpened, linkWaiting, onLink, retryLink } from './linkedLine'

export type TrackCode = typeof import('../track/trackCode')

export const OPEN_TRACK_ID = 'open-gpx'

/** None of these repeats anything from the file, not even its name. */
export const FAILURES: Record<ReadFailure, string> = {
  'not-gpx': 'This file is not a complete GPX.',
  'no-line': 'This GPX has no line in it. Waypoints alone are not drawn.',
  'too-large': 'This file is too large. The limit is 20 MB or 200,000 points.',
  unreadable: 'This file could not be opened.',
  'bad-link': 'The line in this link could not be read.',
  'link-not-loaded': 'The shared line could not be loaded.',
}

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

interface Props {
  /** A file or a link is being read. */
  onReading: () => void
  onOpen: (track: OpenedTrack, code: TrackCode) => void
  failure: ReadFailure | null
  onFailure: (failure: ReadFailure | null) => void
  /** A line drawn by hand is on the map: it is saved nowhere, so opening asks first. */
  drawn: boolean
  /** A file's line is on the map. */
  opened: boolean
  /** Whether that line has something to lose, asked when the file has been read. */
  hasDrawnLine: () => boolean
}

/** The button, the drop target, a link's line and what went wrong. All that is in the first load. */
export function OpenTrack({
  onReading,
  onOpen,
  failure,
  onFailure,
  drawn,
  opened,
  hasDrawnLine,
}: Props) {
  const button = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  const [pending, setPending] = useState<{ track: OpenedTrack; code: TrackCode } | null>(null)
  const asked = drawn ? pending : null
  const input = useRef<HTMLInputElement>(null)
  const reading = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState<'file' | 'link' | null>(null)

  const open = useCallback(
    /** A file, or the payload of a link. */
    async (from: File | string) => {
      const linked = typeof from === 'string'
      // A newer file takes the place of one still being read.
      reading.current?.abort()
      const abort = new AbortController()
      reading.current = abort
      onFailure(null)
      setPending(null)
      onReading()
      setBusy(linked ? 'link' : 'file')
      let loaded = true
      try {
        const code = await import('../track/trackCode')
        if (abort.signal.aborted) return
        const reply = linked ? code.readLinked(from) : await code.readTrack(from, abort.signal)
        if (abort.signal.aborted) return
        if (!reply.ok) onFailure(reply.reason)
        else if (hasDrawnLine()) setPending({ track: reply.track, code })
        else onOpen(reply.track, code)
      } catch {
        // For a link, only its code can fail to load: the link is kept, to be tried again.
        loaded = false
        if (!abort.signal.aborted) onFailure(linked ? 'link-not-loaded' : 'unreadable')
      }
      if (abort.signal.aborted) return
      if (linked && loaded) linkOpened(from)
      setBusy(null)
    },
    [onReading, onOpen, onFailure, hasDrawnLine],
  )

  useEffect(() => {
    if (asked) keep.current?.focus()
  }, [asked])

  // The drawn line went while the question was up: the file is not asked about again.
  useEffect(() => {
    if (!drawn) setPending(null)
  }, [drawn])

  const answer = (replace: boolean) => {
    setPending(null)
    button.current?.focus()
    if (replace && asked) onOpen(asked.track, asked.code)
  }

  useEffect(() => () => reading.current?.abort(), [])

  // A link the page was opened with, or one put in its address since. It waits until it is read,
  // so the double mount of development does not lose it.
  useEffect(() => {
    const read = () => {
      const payload = linkWaiting()
      if (payload !== null) void open(payload)
    }
    read()
    return onLink(read)
  }, [open])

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
        ref={button}
        type="button"
        id={OPEN_TRACK_ID}
        className="open-track surface"
        aria-label="Open GPX"
        data-open={opened || undefined}
        onClick={() => input.current?.click()}
      >
        <Icon name="gpx" filled={opened} />
        <span className="button-label">
          <span className="open-track__verb">Open </span>GPX
        </span>
      </button>
      {/* No `accept`: the iPhone file picker does not know the type and would grey out GPX. */}
      <input ref={input} type="file" hidden onChange={pick} />
      <div className="track-message">
        {busy && (
          <p className="track-message__card surface" role="status">
            Reading the {busy}
          </p>
        )}
        {asked && (
          <div
            className="track-message__card track-message__card--ask surface"
            role="alertdialog"
            aria-label="Replace the drawn line"
            aria-describedby="replace-drawn"
            onKeyDown={(event) => event.key === 'Escape' && answer(false)}
          >
            <p id="replace-drawn">
              Opening {asked.track.shared ? 'the shared line' : 'a GPX'} removes the drawn line.
            </p>
            <button type="button" className="track-message__dismiss" onClick={() => answer(true)}>
              Remove and open
            </button>
            <button
              ref={keep}
              type="button"
              className="track-message__dismiss"
              onClick={() => answer(false)}
            >
              Keep line
            </button>
          </div>
        )}
        {failure && (
          <div className="track-message__card surface" role="alert">
            <p>{FAILURES[failure]}</p>
            {failure === 'link-not-loaded' && (
              <button type="button" className="track-message__dismiss" onClick={() => retryLink()}>
                Try again
              </button>
            )}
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
