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
})
