/** Everything about an open line, loaded with the first file and not before. */
import type { Dashing, GpxErrorReason, TrackLines } from '@ubac/map-engine/track'

export { DrawnLine } from './DrawnLine'
export { TrackPanel } from './TrackPanel'

export interface OpenedTrack {
  name: string | null
  lines: TrackLines
  /** The dashed parts of a drawn line. */
  dashes?: Dashing | undefined
  /** Compass bearing towards rising ground, from the elevations in the file. */
  uphill: number | null
}

export type ReadFailure = GpxErrorReason | 'unreadable'

export type ReadReply = { ok: true; track: OpenedTrack } | { ok: false; reason: ReadFailure }

/** Reads a file in a worker of its own. Aborting stops the worker, and nothing settles. */
export function readTrack(file: File, signal: AbortSignal): Promise<ReadReply> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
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
