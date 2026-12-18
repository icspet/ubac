/**
 * The only door to the network. Range requests with a modest number in flight, retries with
 * growing waits on transient failures (network errors, 408, 425, 429, 5xx), and a failure after
 * the last retry. The free Mapterhorn endpoint is a courtesy (constitution VI): keep
 * `concurrency` low.
 */

export interface HttpStats {
  /** Requests that reached the server, retries included. */
  requests: number
  /** Body bytes received. */
  bytes: number
  retries: number
}

export interface HttpOptions {
  fetch?: typeof fetch
  /** Requests in flight at once. Default 6. */
  concurrency?: number
  /** Retries after the first attempt. Default 4, so five attempts. */
  retries?: number
  /** First wait; it doubles on each retry. Default 1 000 ms, at most 30 000. */
  baseDelayMs?: number
  sleep?: (ms: number) => Promise<void>
}

export interface Probe {
  found: boolean
  etag: string | null
  lastModified: string | null
  size: number | null
}

export interface Http {
  stats: HttpStats
  /** HEAD. A 404 gives `found: false`; any other failure throws. */
  head(url: string): Promise<Probe>
  /** `length` bytes from `offset`. A 404 throws `Bad response code: 404`, as PMTiles does. */
  range(
    url: string,
    offset: number,
    length: number,
    signal?: AbortSignal,
  ): Promise<{ data: ArrayBuffer; etag: string | null }>
  /** The whole body of a small file. */
  get(url: string): Promise<{ data: ArrayBuffer; etag: string | null }>
}

const MAX_DELAY_MS = 30_000
const TRANSIENT = new Set([408, 425, 429])

class Transient extends Error {}

const isTransient = (status: number) => TRANSIENT.has(status) || status >= 500

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export function createHttp(options: HttpOptions = {}): Http {
  const doFetch = options.fetch ?? fetch
  const concurrency = Math.max(1, options.concurrency ?? 6)
  const retries = options.retries ?? 4
  const baseDelay = options.baseDelayMs ?? 1000
  const sleep = options.sleep ?? wait
  const stats: HttpStats = { requests: 0, bytes: 0, retries: 0 }

  let active = 0
  const queue: Array<() => void> = []
  async function slot<T>(fn: () => Promise<T>): Promise<T> {
    // A finished request hands its slot straight to the next waiter, so `active` never overshoots.
    if (active >= concurrency) await new Promise<void>((resolve) => queue.push(resolve))
    else active++
    try {
      return await fn()
    } finally {
      const next = queue.shift()
      if (next) next()
      else active--
    }
  }

  /** One request with retries. `attempt` throws `Transient` for what is worth another try. */
  async function withRetries<T>(what: string, attempt: () => Promise<T>): Promise<T> {
    for (let n = 0; ; n++) {
      try {
        return await slot(attempt)
      } catch (error) {
        const transient = error instanceof Transient || isNetworkError(error)
        if (!transient) throw error
        if (n >= retries) {
          const why = error instanceof Error ? error.message : String(error)
          throw new Error(`${what} failed after ${n + 1} attempts: ${why}`, { cause: error })
        }
        stats.retries++
        await sleep(Math.min(MAX_DELAY_MS, baseDelay * 2 ** n))
      }
    }
  }

  const checkStatus = (response: Response, ok: number[]) => {
    if (ok.includes(response.status)) return
    if (isTransient(response.status)) throw new Transient(`Bad response code: ${response.status}`)
    throw new Error(`Bad response code: ${response.status}`)
  }

  const etagOf = (response: Response) => response.headers.get('etag') || null

  return {
    stats,

    async head(url) {
      return withRetries(`HEAD ${url}`, async () => {
        stats.requests++
        const response = await doFetch(url, { method: 'HEAD' })
        if (response.status === 404)
          return { found: false, etag: null, lastModified: null, size: null }
        checkStatus(response, [200])
        const size = Number(response.headers.get('content-length'))
        return {
          found: true,
          etag: etagOf(response),
          lastModified: response.headers.get('last-modified'),
          size: Number.isFinite(size) && size > 0 ? size : null,
        }
      })
    },

    async range(url, offset, length, signal) {
      return withRetries(`GET ${url} bytes ${offset}+${length}`, async () => {
        stats.requests++
        const init: RequestInit = { headers: { Range: `bytes=${offset}-${offset + length - 1}` } }
        if (signal) init.signal = signal
        const response = await doFetch(url, init)
        if (response.status === 200) {
          await response.body?.cancel()
          throw new Error(`${url} ignored the Range header and sent the whole file`)
        }
        checkStatus(response, [206])
        const data = await response.arrayBuffer()
        stats.bytes += data.byteLength
        const range = /^bytes (\d+)-(\d+)\//.exec(response.headers.get('content-range') ?? '')
        const want = range ? Number(range[2]) - Number(range[1]) + 1 : length
        if (data.byteLength !== want || (range && Number(range[1]) !== offset)) {
          throw new Transient(`got ${data.byteLength} bytes, expected ${want}`)
        }
        return { data, etag: etagOf(response) }
      })
    },

    async get(url) {
      return withRetries(`GET ${url}`, async () => {
        stats.requests++
        const response = await doFetch(url)
        checkStatus(response, [200])
        const data = await response.arrayBuffer()
        stats.bytes += data.byteLength
        return { data, etag: etagOf(response) }
      })
    },
  }
}

/** A failed `fetch` (DNS, reset, timeout) rejects with a TypeError or a system error. */
function isNetworkError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  if (error.name === 'AbortError') return false
  return error instanceof TypeError || 'code' in error
}
