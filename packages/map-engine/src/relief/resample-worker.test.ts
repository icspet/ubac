import { describe, expect, it, vi } from 'vitest'
import {
  type ResamplePort,
  type ResampleReply,
  type ResampleRequest,
  resampleClient,
  serveResample,
} from './resample-worker'

const window = { scale: 2, x0: 0, y0: 256 }
const image = () => ({ data: new Uint8ClampedArray(512 * 512 * 4), width: 512, height: 512 })

/** A worker and the page, joined: what one posts, the other gets on the next turn. */
function pair(deps: Parameters<typeof serveResample>[1]) {
  const post = <T>(to: () => ((event: { data: T }) => void) | null) =>
    vi.fn((data: T) => queueMicrotask(() => to()?.({ data })))
  const page: ResamplePort<ResampleRequest, ResampleReply> = {
    onmessage: null,
    onerror: null,
    postMessage: post(() => worker.onmessage),
  }
  const worker: ResamplePort<ResampleReply, ResampleRequest> = {
    onmessage: null,
    onerror: null,
    postMessage: post(() => page.onmessage),
  }
  serveResample(worker, deps)
  return { page, worker }
}

describe('resampling in a worker', () => {
  it('decodes the parent, resamples it and answers with the encoded tile', async () => {
    const encodePng = vi.fn(async () => new Uint8Array([9]).buffer)
    const { page } = pair({ decodeImage: async () => image(), encodePng })
    const resample = resampleClient(() => page)
    const out = await resample(new ArrayBuffer(4), window, new AbortController().signal)
    expect(new Uint8Array(out)).toEqual(new Uint8Array([9]))
    expect(encodePng).toHaveBeenCalledWith(expect.any(Uint8ClampedArray), 512, 512)
  })

  it('keeps the cause of a failure', async () => {
    const { page } = pair({
      decodeImage: async () => {
        throw new Error('The source image could not be decoded.')
      },
      encodePng: async () => new ArrayBuffer(0),
    })
    const resample = resampleClient(() => page)
    await expect(
      resample(new ArrayBuffer(4), window, new AbortController().signal),
    ).rejects.toThrow('The source image could not be decoded.')
  })

  it('cancels: rejects at once and does not encode', async () => {
    const encodePng = vi.fn(async () => new ArrayBuffer(0))
    let decoded = (_: ReturnType<typeof image>) => {}
    const { page } = pair({
      decodeImage: () => new Promise((resolve) => (decoded = resolve)),
      encodePng,
    })
    const abort = new AbortController()
    const pending = resampleClient(() => page)(new ArrayBuffer(4), window, abort.signal)
    await new Promise((resolve) => setTimeout(resolve))
    abort.abort()
    await expect(pending).rejects.toThrow(/abort/i)
    await new Promise((resolve) => setTimeout(resolve))
    decoded(image())
    await new Promise((resolve) => setTimeout(resolve))
    expect(encodePng).not.toHaveBeenCalled()
  })

  it('rejects what is waiting when the worker fails, and starts another', async () => {
    const workers: ResamplePort<ResampleRequest, ResampleReply>[] = []
    const resample = resampleClient(() => {
      const port: ResamplePort<ResampleRequest, ResampleReply> = {
        onmessage: null,
        onerror: null,
        postMessage: () => {},
        terminate: vi.fn(),
      }
      workers.push(port)
      return port
    })
    const signal = new AbortController().signal
    const first = resample(new ArrayBuffer(4), window, signal)
    workers[0]?.onerror?.({ message: 'cannot load' })
    await expect(first).rejects.toThrow('cannot load')
    expect(workers[0]?.terminate).toHaveBeenCalledOnce()
    resample(new ArrayBuffer(4), window, signal).catch(() => {})
    expect(workers).toHaveLength(2)
  })
})
