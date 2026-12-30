/** Everything about an open line, loaded with the first file and not before. */
import {
  type Dashing,
  type GpxErrorReason,
  readLink,
  type TrackLines,
} from '@ubac/map-engine/track'

export { DrawnLine } from './DrawnLine'
export { TrackPanel } from './TrackPanel'

export interface OpenedTrack {
  name: string | null
  lines: TrackLines
  /** The dashed parts of a drawn line. */
  dashes?: Dashing | undefined
  /** Compass bearing towards rising ground, from the elevations in the file. */
  uphill: number | null
  /** Set for a line that came in a link: how it was made where it came from. */
  shared?: { drawn: boolean; paths: boolean; simplified: boolean } | undefined
}

export type ReadFailure = GpxErrorReason | 'unreadable' | 'bad-link' | 'link-not-loaded'

export type ReadReply = { ok: true; track: OpenedTrack } | { ok: false; reason: ReadFailure }

/** The line of a link. It is short, so it is read here. */
export function readLinked(payload: string): ReadReply {
  const line = readLink(payload)
  if (!line) return { ok: false, reason: 'bad-link' }
  const { name, lines, dashes, ...shared } = line
  return { ok: true, track: { name, lines, dashes, uphill: null, shared } }
}

/** Reads a file in a worker of its own. Aborting stops the worker, and nothing settles. */
export function readTrack(file: File, signal: AbortSignal): Promise<ReadReply> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
      name: 'line file',
    })
    const done = (reply: ReadReply) => {
      worker.terminate()
      resolve(reply)
    }
    signal.addEventListener('abort', () => worker.terminate(), { once: true })
    worker.onmessage = (event: MessageEvent<ReadReply>) => done(event.data)
    // Handled here, so the browser does not print it.
    worker.onerror = (event) => {
      event.preventDefault()
      done({ ok: false, reason: 'unreadable' })
    }
    worker.postMessage(file)
  })
}
