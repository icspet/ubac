/**
 * Upsampling a coarser elevation tile for a finer one, off the main thread (constitution V). This
 * file holds both ends of the messages: `serveResample` runs in the worker, `resampleClient` on the
 * page. Each takes its end of the channel, so tests join them without a worker.
 */
import type { DecodedImage } from '../slope/core'
import { type OverscaleWindow, overscaleTerrarium } from '../slope/dem-source'

export type ResampleWindow = Pick<OverscaleWindow, 'scale' | 'x0' | 'y0'>

export type ResampleRequest =
  | { type: 'resample'; id: number; parent: ArrayBuffer; window: ResampleWindow }
  | { type: 'cancel'; id: number }

export type ResampleReply = { id: number; data: ArrayBuffer } | { id: number; error: string }

/** The part of a `Worker`, or of a worker's own scope, that the messages use. */
export interface ResamplePort<Out, In> {
  postMessage: (message: Out, options?: { transfer: ArrayBuffer[] }) => void
  onmessage: ((event: { data: In }) => void) | null
  onerror: ((event: { message?: string }) => void) | null
  /** Only the page's end has it. */
  terminate?: () => void
}

export interface ResampleDeps {
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  encodePng: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ArrayBuffer>
}

export function serveResample(
  port: ResamplePort<ResampleReply, ResampleRequest>,
  deps: ResampleDeps,
): void {
  /** Requests being worked on, less the cancelled ones. */
  const live = new Set<number>()
  port.onmessage = async ({ data: message }) => {
    if (message.type === 'cancel') {
      live.delete(message.id)
      return
    }
    const { id, parent, window } = message
    live.add(id)
    try {
      const image = await deps.decodeImage(parent)
      if (!live.has(id)) return
      const rgba = overscaleTerrarium(image, window, 'extend')
      const data = await deps.encodePng(rgba, image.width, image.height)
      if (live.has(id)) port.postMessage({ id, data }, { transfer: [data] })
    } catch (error) {
      if (live.has(id)) {
        port.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
      }
    } finally {
      live.delete(id)
    }
  }
}

interface Waiting {
  resolve: (data: ArrayBuffer) => void
  reject: (error: unknown) => void
}

export type Resample = (
  parent: ArrayBuffer,
  window: ResampleWindow,
  signal: AbortSignal,
) => Promise<ArrayBuffer>

/** Makes the worker on the first tile that needs it, and a new one after a worker error. */
export function resampleClient(
  createWorker: () => ResamplePort<ResampleRequest, ResampleReply>,
): Resample {
  const waiting = new Map<number, Waiting>()
  let worker: ResamplePort<ResampleRequest, ResampleReply> | undefined
  let nextId = 0

  const start = () => {
    const port = createWorker()
    port.onmessage = ({ data: reply }) => {
      const request = waiting.get(reply.id)
      if (!request) return
      waiting.delete(reply.id)
      if ('error' in reply) request.reject(new Error(`Cannot resample elevation: ${reply.error}`))
      else request.resolve(reply.data)
    }
    port.onerror = (event) => {
      worker = undefined
      port.terminate?.()
      const error = new Error(`The elevation worker failed: ${event.message ?? 'no message'}`)
      for (const request of waiting.values()) request.reject(error)
      waiting.clear()
    }
    return port
  }

  return (parent, window, signal) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted()
      worker ??= start()
      const port = worker
      const id = nextId++
      const abort = () => {
        waiting.delete(id)
        port.postMessage({ type: 'cancel', id })
        reject(signal.reason)
      }
      const done =
        <T>(settle: (value: T) => void) =>
        (value: T) => {
          signal.removeEventListener('abort', abort)
          settle(value)
        }
      waiting.set(id, { resolve: done(resolve), reject: done(reject) })
      signal.addEventListener('abort', abort, { once: true })
      port.postMessage({ type: 'resample', id, parent, window })
    })
}
