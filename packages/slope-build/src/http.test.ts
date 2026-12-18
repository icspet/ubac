import { describe, expect, it } from 'vitest'
import { fakeServer } from './fake-server'
import { createHttp } from './http'

const URL = 'https://example.test/a.pmtiles'
const BYTES = Uint8Array.from({ length: 100 }, (_, i) => i)
const serve = () => fakeServer(new Map([[URL, { bytes: BYTES, etag: '"e1"' }]]))
const make = (server: ReturnType<typeof serve>, over = {}) => {
  const delays: number[] = []
  const http = createHttp({
    fetch: server.fetch,
    sleep: async (ms) => {
      delays.push(ms)
    },
    ...over,
  })
  return { http, delays }
}

describe('http', () => {
  it('probes a file with HEAD and reads its ETag', async () => {
    const { http } = make(serve())
    expect(await http.head(URL)).toMatchObject({ found: true, etag: '"e1"', size: 100 })
    expect(await http.head('https://example.test/none')).toMatchObject({ found: false, etag: null })
  })

  it('reads a byte range and counts the request and the bytes', async () => {
    const { http } = make(serve())
    const got = await http.range(URL, 10, 5)
    expect(Array.from(new Uint8Array(got.data))).toEqual([10, 11, 12, 13, 14])
    expect(got.etag).toBe('"e1"')
    expect(http.stats).toMatchObject({ requests: 1, bytes: 5, retries: 0 })
  })

  it('retries a 503 and a network error with growing waits, then succeeds', async () => {
    const server = serve()
    let n = 0
    server.faults = () => {
      n++
      if (n === 1) return 503
      if (n === 2) return new TypeError('fetch failed')
      return undefined
    }
    const { http, delays } = make(server, { baseDelayMs: 100 })
    const got = await http.range(URL, 0, 4)
    expect(got.data.byteLength).toBe(4)
    expect(delays).toEqual([100, 200])
    expect(http.stats.retries).toBe(2)
  })

  it('waits for the Retry-After of a 429 when it is longer than the backoff', async () => {
    const server = serve()
    let n = 0
    server.faults = () => (n++ === 0 ? { status: 429, headers: { 'retry-after': '7' } } : undefined)
    const { http, delays } = make(server, { baseDelayMs: 100 })
    await http.range(URL, 0, 4)
    expect(delays).toEqual([7000])
  })

  it('gives every request a timeout signal', async () => {
    const signals: Array<AbortSignal | null | undefined> = []
    const base = serve()
    const http = createHttp({
      fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
        signals.push(init?.signal)
        return base.fetch(input, init)
      }) as typeof fetch,
    })
    await http.head(URL)
    await http.range(URL, 0, 4)
    await http.get(URL)
    expect(signals).toHaveLength(3)
    for (const s of signals) expect(s).toBeInstanceOf(AbortSignal)
  })

  it('fails after the retries are used up, saying what failed', async () => {
    const server = serve()
    server.faults = () => 500
    const { http } = make(server, { retries: 3 })
    await expect(http.range(URL, 0, 4)).rejects.toThrow(/500/)
    expect(server.log).toHaveLength(4)
  })

  it('retries a body of the wrong length, then fails', async () => {
    const server = serve()
    server.truncate = true
    const { http } = make(server, { retries: 2 })
    await expect(http.range(URL, 0, 10)).rejects.toThrow(/bytes/)
    expect(server.log).toHaveLength(3)
  })

  it('does not retry a 404 or a 403, and a 404 reads as the PMTiles message', async () => {
    const server = serve()
    const { http } = make(server)
    await expect(http.range('https://example.test/none', 0, 4)).rejects.toThrow(
      /^Bad response code: 404$/,
    )
    server.faults = () => 403
    await expect(http.range(URL, 0, 4)).rejects.toThrow(/403/)
    expect(server.log).toHaveLength(2)
  })

  it('refuses a server that ignores Range, instead of reading a whole archive', async () => {
    const server = serve()
    server.ignoreRange = true
    const { http } = make(server)
    await expect(http.range(URL, 0, 4)).rejects.toThrow(/range/i)
  })

  it('keeps at most `concurrency` requests in flight', async () => {
    const server = serve()
    const { http } = make(server, { concurrency: 3 })
    await Promise.all(Array.from({ length: 20 }, (_, i) => http.range(URL, i, 1)))
    expect(server.maxInFlight).toBe(3)
    expect(server.log).toHaveLength(20)
  })
})
