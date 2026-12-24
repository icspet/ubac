import { describe, expect, it, vi } from 'vitest'
import { type Cancel, type JobPort, type JobReply, serveJobs, workerJobs } from './worker-jobs'

type Job = { name: string }
const later = () => new Promise((resolve) => setTimeout(resolve))

describe('jobs in a worker', () => {
  it('does not do a job cancelled while it was waiting, and rejects it at once', async () => {
    const done: string[] = []
    const post = <T>(to: () => ((event: { data: T }) => void) | null) =>
      vi.fn((data: T) => queueMicrotask(() => to()?.({ data })))
    const page: JobPort<(Job & { id: number }) | Cancel, JobReply> = {
      onmessage: null,
      onerror: null,
      postMessage: post(() => worker.onmessage),
    }
    const worker: JobPort<JobReply, (Job & { id: number }) | Cancel> = {
      onmessage: null,
      onerror: null,
      postMessage: post(() => page.onmessage),
    }
    serveJobs<Job>(worker, async ({ name }, cancelled) => {
      await later()
      if (cancelled()) return
      done.push(name)
      return new ArrayBuffer(1)
    })
    const run = workerJobs<Job>(() => page, { cannot: 'Cannot', failed: 'Failed' })
    const abort = new AbortController()
    const dropped = run({ name: 'dropped' }, abort.signal)
    const kept = run({ name: 'kept' }, new AbortController().signal)
    abort.abort()
    await expect(dropped).rejects.toThrow(/abort/i)
    await kept
    expect(done).toEqual(['kept'])
  })

  // An ImageBitmap holds memory until it is closed.
  it('closes a result nobody waits for any more, at either end', async () => {
    const closed: string[] = []
    const result = (name: string) => ({ close: () => closed.push(name) }) as unknown as ImageBitmap
    const page: JobPort<(Job & { id: number }) | Cancel, JobReply<ImageBitmap>> = {
      onmessage: null,
      onerror: null,
      postMessage: () => {},
    }
    const run = workerJobs<Job, ImageBitmap>(() => page, { cannot: 'Cannot', failed: 'Failed' })
    const abort = new AbortController()
    const dropped = run({ name: 'late' }, abort.signal)
    abort.abort()
    // The reply had left the worker before the cancel reached it.
    page.onmessage?.({ data: { id: 0, data: result('on the page') } })
    await expect(dropped).rejects.toThrow(/abort/i)

    const worker: JobPort<JobReply<ImageBitmap>, (Job & { id: number }) | Cancel> = {
      onmessage: null,
      onerror: null,
      postMessage: () => {},
    }
    serveJobs<Job, ImageBitmap>(worker, async ({ name }) => {
      await later()
      return result(name)
    })
    worker.onmessage?.({ data: { id: 1, name: 'in the worker' } })
    worker.onmessage?.({ data: { type: 'cancel', id: 1 } })
    await later()
    await later()
    expect(closed).toEqual(['on the page', 'in the worker'])
  })
})
