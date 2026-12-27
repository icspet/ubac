import { gpxFileName } from '@ubac/map-engine/track'
import { useEffect, useRef, useState } from 'react'
import { download } from '../track/download'
import { Icon } from '../ui/Icon'
import { LazyPart } from '../ui/lazyPart'
import { Segmented } from '../ui/Segmented'
import { canMakeVideos, type Progress, recordVideo, type VideoLine } from './record'
import { canShare, shareFile } from './share'
import './VideoDialog.css'

const loadLineMaker = () => import('../poster/LineMaker')
const KINDS = [
  { id: 'video', label: 'Video' },
  { id: 'poster', label: 'Poster' },
  { id: 'card', label: 'Card' },
] as const
type Kind = (typeof KINDS)[number]['id']

type State =
  | { step: 'checking' | 'cannot' | 'ready' | 'failed' }
  | { step: 'making'; progress: Progress }
  | { step: 'done'; file: File; url: string }

const videoFileName = (name: string | null) => gpxFileName(name).replace(/\.gpx$/, '.mp4')

const working = ({ stage, share }: Progress) =>
  `${stage === 'loading' ? 'Loading the map' : 'Making the video'}: ${Math.floor(share * 100)}%`

/** Makes a video, a poster or a pocket card of the line, shows it and saves it. Closing it stops the work. */
export default function VideoDialog({ line, onClose }: { line: VideoLine; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const work = useRef<AbortController | null>(null)
  const [state, setState] = useState<State>({ step: 'checking' })
  const [kind, setKind] = useState<Kind>('video')
  // Once chosen one stays, hidden, so that going back to another loses neither.
  const [chosen, setChosen] = useState<Exclude<Kind, 'video'>[]>([])
  const [pictureBusy, setPictureBusy] = useState(false)

  useEffect(() => {
    let gone = false
    dialog.current?.showModal()
    canMakeVideos().then((can) => {
      if (!gone) setState({ step: can ? 'ready' : 'cannot' })
    })
    return () => {
      gone = true
      work.current?.abort()
    }
  }, [])
  const url = state.step === 'done' ? state.url : null
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url)
  }, [url])

  const make = async () => {
    if (!canvas.current || !stage.current) return
    const abort = new AbortController()
    work.current = abort
    setState({ step: 'making', progress: { stage: 'loading', share: 0 } })
    let shown = ''
    try {
      const blob = await recordVideo(line, {
        canvas: canvas.current,
        stage: stage.current,
        signal: abort.signal,
        onProgress: (progress) => {
          // Only when the words change: not once a frame.
          if (abort.signal.aborted || working(progress) === shown) return
          shown = working(progress)
          setState({ step: 'making', progress })
        },
      })
      const file = new File([blob], videoFileName(line.name), { type: blob.type })
      setState({ step: 'done', file, url: URL.createObjectURL(file) })
    } catch {
      // Not logged: an error may quote the places of the line.
      if (!abort.signal.aborted) setState({ step: 'failed' })
    }
  }
  const cancel = () => {
    work.current?.abort()
    setState({ step: 'ready' })
  }
  const making = state.step === 'making'
  return (
    <dialog
      ref={dialog}
      className="video-dialog surface"
      aria-labelledby="video-title"
      onClose={onClose}
    >
      <div className="video-dialog__head">
        <h2 id="video-title">{KINDS.find((k) => k.id === kind)?.label} of the line</h2>
        <button
          type="button"
          className="icon-button"
          aria-label={`Close the ${kind}`}
          onClick={() => dialog.current?.close()}
        >
          <Icon name="close" />
        </button>
      </div>
      {/* One map at a time: the choice waits while one is being drawn. */}
      <fieldset className="video-dialog__kind" disabled={making || pictureBusy}>
        <Segmented
          legend="What to make"
          name="ubac-share"
          options={KINDS}
          value={kind}
          onChange={(next) => {
            setKind(next)
            if (next !== 'video' && !chosen.includes(next)) setChosen([...chosen, next])
          }}
        />
      </fieldset>
      <div className="video-dialog__body" hidden={kind !== 'video'}>
        {(state.step === 'ready' || state.step === 'checking') && (
          <div className="video-dialog__text">
            <p>A 20 second video for sharing. The line and the video stay on this device.</p>
            {line.name && (
              <p>
                The name of the line is in it: <b dir="auto">{line.name}</b>
              </p>
            )}
            <p>It shows where the line goes. Trim it first to leave out the start or the end.</p>
          </div>
        )}
        <canvas ref={canvas} width={1080} height={1920} hidden={!making} />
        {/* The map the frames are taken from: it needs its size, and nobody needs to see it. */}
        <div className="video-dialog__stage" aria-hidden="true" inert>
          <div ref={stage} />
        </div>
        {state.step === 'done' && (
          // biome-ignore lint/a11y/useMediaCaption: it has no sound
          <video src={state.url} controls playsInline autoPlay loop muted />
        )}
        <p className="video-dialog__status" role="status">
          {state.step === 'cannot' && 'This browser cannot make videos.'}
          {state.step === 'failed' && 'The video could not be made.'}
          {state.step === 'done' && 'The video is ready.'}
          {making && 'Keep this page open.'}
        </p>
        {making && (
          <label className="video-dialog__progress">
            {working(state.progress)}
            <progress max={1} value={state.progress.share} />
          </label>
        )}
        <div className="video-dialog__actions">
          {(state.step === 'ready' || state.step === 'checking' || state.step === 'failed') && (
            <button
              type="button"
              className="video-dialog__main"
              disabled={state.step === 'checking'}
              onClick={() => void make()}
            >
              {state.step === 'failed' ? 'Try again' : 'Make video'}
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
                <button
                  type="button"
                  className="retry-button"
                  onClick={() => shareFile(state.file)}
                >
                  Share
                </button>
              )}
              <button
                type="button"
                className="video-dialog__main"
                onClick={() => download(state.file.name, state.file)}
              >
                Save video
              </button>
            </>
          )}
        </div>
      </div>
      {chosen.map((picture) => (
        <div key={picture} className="video-dialog__body" hidden={kind !== picture}>
          <LazyPart load={loadLineMaker} props={{ kind: picture, line, onBusy: setPictureBusy }} />
        </div>
      ))}
    </dialog>
  )
}
