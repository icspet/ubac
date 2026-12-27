import { gpxFileName } from '@ubac/map-engine/track'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { download } from '../track/download'
import { canShare, shareFile } from '../video/share'
import './PictureMaker.css'

export interface Picture {
  blob: Blob
  /** What of the map or the line's places is not in the picture; empty for none. */
  missing: string
  /** All the words written on it. */
  words: string
}

export interface Field {
  label: string
  initial?: string
  length: number
}

interface Props {
  /** "poster" or "card", as written in its buttons. */
  noun: 'poster' | 'card'
  /** How it is named to who cannot see it. */
  alt: string
  intro: ReactNode
  /** The first one is the name, which the file is named after. */
  fields: readonly Field[]
  make: (values: string[], options: { stage: HTMLElement; signal: AbortSignal }) => Promise<Picture>
  onBusy: (busy: boolean) => void
}

type State =
  | { step: 'ready' | 'making' | 'failed' }
  | { step: 'done'; file: File; url: string; picture: Picture }

const pictureFileName = (name: string) => gpxFileName(name || null).replace(/\.gpx$/, '.png')

/** Makes a picture of the line, shows it and saves it. Leaving the dialog stops the work. */
export function PictureMaker({ noun, alt, intro, fields, make, onBusy }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const work = useRef<AbortController | null>(null)
  const [values, setValues] = useState(() => fields.map((field) => field.initial ?? ''))
  const [state, setState] = useState<State>({ step: 'ready' })

  useEffect(() => () => work.current?.abort(), [])
  const url = state.step === 'done' ? state.url : null
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url)
  }, [url])

  const making = state.step === 'making'
  useEffect(() => onBusy(making), [making, onBusy])

  const start = async () => {
    if (!stage.current) return
    const abort = new AbortController()
    work.current = abort
    setState({ step: 'making' })
    try {
      const picture = await make(values, { stage: stage.current, signal: abort.signal })
      const name = pictureFileName(values[0]?.trim() ?? '')
      const file = new File([picture.blob], name, { type: 'image/png' })
      setState({ step: 'done', file, url: URL.createObjectURL(file), picture })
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
  const retype = (at: number, value: string) => {
    setValues((were) => were.map((was, i) => (i === at ? value : was)))
    setState({ step: 'ready' })
  }

  return (
    <>
      {state.step !== 'done' && <div className="video-dialog__text">{intro}</div>}
      <form
        className="poster-form"
        onSubmit={(event) => {
          event.preventDefault()
          if (!making) void start()
        }}
      >
        {fields.map(({ label, length }, i) => (
          <label key={label}>
            {label}
            <input
              type="text"
              dir="auto"
              autoComplete="off"
              maxLength={length}
              value={values[i]}
              disabled={making}
              onChange={(event) => retype(i, event.target.value)}
            />
          </label>
        ))}
        {/* Enter in a field makes the picture. */}
        <button type="submit" hidden />
      </form>
      {/* The map the picture is taken from: it needs its size, and nobody needs to see it. */}
      <div className="video-dialog__stage" aria-hidden="true" inert>
        <div ref={stage} />
      </div>
      {state.step === 'done' && (
        <img
          className={`poster-preview poster-preview--${noun}`}
          src={state.url}
          alt={`${alt}. ${state.picture.words}`}
        />
      )}
      <p className="video-dialog__status" role="status">
        {state.step === 'failed' && `The ${noun} could not be made.`}
        {state.step === 'done' && `The ${noun} is ready. ${state.picture.missing}`}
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
          <button type="button" className="video-dialog__main" onClick={() => void start()}>
            {state.step === 'failed' ? 'Try again' : `Make ${noun}`}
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
              Save {noun}
            </button>
          </>
        )}
      </div>
    </>
  )
}
