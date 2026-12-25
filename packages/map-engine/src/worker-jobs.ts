/**
 * Jobs done in a worker, one reply each, that can be cancelled. Both ends of the messages:
 * `workerJobs` runs on the page, `serveJobs` in the worker. Each takes its end of the channel, so
 * tests join them without a worker.
 */

export type Cancel = { type: 'cancel'; id: number }

export type JobReply<Result = ArrayBuffer> =
  { id: number; data: Result } | { id: number; error: string }

/** The part of a `Worker`, or of a worker's own scope, that the messages use. */
export interface JobPort<Out, In> {
  postMessage: (message: Out, options?: { transfer: Transferable[] }) => void
  onmessage: ((event: { data: In }) => void) | null
  onerror: ((event: { message?: string }) => void) | null
  /** Only the page's end has it. */
  terminate?: () => void
}

/** Frees at once what holds memory until it is closed, as an ImageBitmap. */
const discard = (data: unknown) => (data as { close?: () => void }).close?.()

interface Waiting<Result> {
  resolve: (data: Result) => void
  reject: (error: unknown) => void
}

/**
 * Makes the worker on the first job, and a new one after a worker error. `cannot` and `failed`
 * begin the messages of a job that fails and of a worker that does.
 */
export function workerJobs<Job extends object, Result = ArrayBuffer>(
  createWorker: () => JobPort<(Job & { id: number }) | Cancel, JobReply<Result>>,
  { cannot, failed }: { cannot: string; failed: string },
) {
  const waiting = new Map<number, Waiting<Result>>()
  let worker: ReturnType<typeof createWorker> | undefined
  let nextId = 0

  const stop = (reason: string) => {
    worker?.terminate?.()
    worker = undefined
    for (const request of waiting.values()) request.reject(new Error(reason))
    waiting.clear()
  }

  const start = () => {
    const port = createWorker()
    port.onmessage = ({ data: reply }) => {
      const request = waiting.get(reply.id)
      if (!request) {
        if ('data' in reply) discard(reply.data)
        return
      }
      waiting.delete(reply.id)
      if ('error' in reply) request.reject(new Error(`${cannot}: ${reply.error}`))
      else request.resolve(reply.data)
    }
    port.onerror = (event) => stop(`${failed}: ${event.message ?? 'no message'}`)
    return port
  }

  const run = (job: Job, signal: AbortSignal, transfer: ArrayBuffer[] = []) =>
    new Promise<Result>((resolve, reject) => {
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
      port.postMessage({ ...job, id }, { transfer })
    })

  return Object.assign(run, { stop })
}

/**
 * `work` returns nothing when `cancelled` says that the job is no longer wanted. `transferOf` names
 * what of a result is handed over rather than copied: the result itself, unless it says otherwise.
 */
export function serveJobs<Job extends object, Result = ArrayBuffer>(
  port: JobPort<JobReply<Result>, (Job & { id: number }) | Cancel>,
  work: (job: Job, cancelled: () => boolean) => Promise<Result | undefined>,
  transferOf: (data: Result) => Transferable[] = (data) => [data as Transferable],
): void {
  /** Jobs being worked on, less the cancelled ones. */
  const live = new Set<number>()
  port.onmessage = async ({ data: message }) => {
    if ('type' in message && message.type === 'cancel') {
      live.delete(message.id)
      return
    }
    const job = message as Job & { id: number }
    const { id } = job
    live.add(id)
    try {
      const data = await work(job, () => !live.has(id))
      if (!data) return
      if (live.has(id)) port.postMessage({ id, data }, { transfer: transferOf(data) })
      else discard(data)
    } catch (error) {
      if (live.has(id)) {
        port.postMessage({ id, error: error instanceof Error ? error.message : String(error) })
      }
    } finally {
      live.delete(id)
    }
  }
}
