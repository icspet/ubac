import { gpxFileName } from '@ubac/map-engine/track'
import { useEffect, useRef, useState } from 'react'
import { download } from '../track/download'
import type { VideoLine } from '../video/record'
import { canShare, shareFile } from '../video/share'
import { makePoster, type Poster } from './makePoster'
import './PosterMaker.css'

type State =
  | { step: 'ready' | 'making' | 'failed' }
  | { step: 'done'; file: File; url: string; poster: Poster }

const posterFileName = (name: string) => gpxFileName(name || null).replace(/\.gpx$/, '.png')

/** Makes a poster of the line, shows it and saves it. Leaving the dialog stops the work. */
export default function PosterMaker({
  line,
  onBusy,
}: {
  line: VideoLine
  onBusy: (busy: boolean) => void
}) {
  const stage = useRef<HTMLDivElement>(null)
  const work = useRef<AbortController | null>(null)
  // Typed here, and never filled in from the file: both can say where and when.
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [state, setState] = useState<State>({ step: 'ready' })

  useEffect(() => () => work.current?.abort(), [])
  const url = state.step === 'done' ? state.url : null
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url)
  }, [url])

  const making = state.step === 'making'
  useEffect(() => onBusy(making), [making, onBusy])

  const make = async () => {
    if (!stage.current) return
    const abort = new AbortController()
    work.current = abort
    setState({ step: 'making' })
    try {
      const title = { name, date }
      const poster = await makePoster(line, title, { stage: stage.current, signal: abort.signal })
      const file = new File([poster.blob], posterFileName(name.trim()), { type: 'image/png' })
      setState({ step: 'done', file, url: URL.createObjectURL(file), poster })
    } catch {
      // Not logged: an error may quote the places of the line.
      if (!abort.signal.aborted) setState({ step: 'failed' })
    }
  }
  const cancel = () => {
    work.current?.abort()
    setState({ step: 'ready' })
  }
  /** New words make the picture shown an old one. */
  const retype = (set: (value: string) => void) => (value: string) => {
    set(value)
    setState({ step: 'ready' })
  }
  const fields = [
    { label: 'Name, optional', value: name, set: retype(setName), length: 60 },
    { label: 'Date, optional', value: date, set: retype(setDate), length: 40 },
  ]

  return (
    <>
      {state.step !== 'done' && (
        <div className="video-dialog__text">
          <p>A 3:4 picture for printing. The line and the picture stay on this device.</p>
          <p>It shows where the line goes. Trim it first to leave out the start or the end.</p>
        </div>
      )}
      <form
        className="poster-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!making) void make()
        }}
      >
        {fields.map(({ label, value, set, length }) => (
          <label key={label}>
            {label}
            <input
              type="text"
              dir="auto"
              autoComplete="off"
              maxLength={length}
              value={value}
              disabled={making}
              onChange={(event) => set(event.target.value)}
            />
          </label>
        ))}
        {/* Enter in a field makes the poster. */}
        <button type="submit" hidden />
      </form>
      {/* The map the picture is taken from: it needs its size, and nobody needs to see it. */}
      <div className="video-dialog__stage" aria-hidden="true" inert>
        <div ref={stage} />
      </div>
      {state.step === 'done' && (
        <img className="poster-preview" src={state.url} alt={`Poster. ${state.poster.words}`} />
      )}
      <p className="video-dialog__status" role="status">
        {state.step === 'failed' && 'The poster could not be made.'}
        {state.step === 'done' && `The poster is ready. ${state.poster.missing}`}
        {making && 'Keep this page open.'}
      </p>
      {making && (
        <label className="video-dialog__progress">
          Loading the map
          <progress />
        </label>
      )}
      <div className="video-dialog__actions">
        {(state.step === 'ready' || state.step === 'failed') && (
          <button type="button" className="video-dialog__main" onClick={() => void make()}>
            {state.step === 'failed' ? 'Try again' : 'Make poster'}
          </button>
        )}
        {making && (
          <button type="button" className="retry-button" onClick={cancel}>
            Cancel
          </button>
        )}
        {state.step === 'done' && (
          <>
            {canShare(state.file) && (
              <button type="button" className="retry-button" onClick={() => shareFile(state.file)}>
                Share
              </button>
            )}
            <button
              type="button"
              className="video-dialog__main"
              onClick={() => download(state.file.name, state.file)}
            >
              Save poster
            </button>
          </>
        )}
      </div>
    </>
  )
}
