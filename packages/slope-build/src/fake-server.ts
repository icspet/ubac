import type { DecodedImage } from '@ubac/map-engine/slope'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { demTile } from './fixtures'
import { type PmtilesTile, writePmtiles } from './pmtiles-writer'

/** Test helpers: tiny DEM archives in memory and a `fetch` that serves them with HEAD and Range. */

/** Side of the fake DEM tiles. Real ones are 512. */
export const FAKE_SIZE = 8

/** Fake "DEM tile bytes": the RGBA pixels of a Terrarium tile, uncompressed. */
export function fakeDemBytes(elevation: (x: number, y: number) => number): Uint8Array {
  return new Uint8Array(demTile(FAKE_SIZE, elevation).data)
}

export async function fakeDecode(bytes: ArrayBuffer): Promise<DecodedImage> {
  if (bytes.byteLength !== FAKE_SIZE * FAKE_SIZE * 4) throw new Error('Not a fake DEM tile')
  return {
    data: new Uint8ClampedArray(bytes.slice(0)),
    width: FAKE_SIZE,
    height: FAKE_SIZE,
  }
}

export function fakeArchive(tiles: PmtilesTile[]): Uint8Array {
  return writePmtiles(tiles)
}

export class MemorySource implements Source {
  private readonly bytes: Uint8Array
  constructor(bytes: Uint8Array) {
    this.bytes = bytes
  }
  getKey() {
    return 'memory'
  }
  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    const slice = this.bytes.slice(offset, offset + length)
    return { data: slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength) }
  }
}

export const openBytes = (bytes: Uint8Array) => new PMTiles(new MemorySource(bytes))

export interface FakeEntry {
  bytes: Uint8Array
  etag: string
}

export interface FakeRequest {
  method: string
  url: string
  range?: [number, number]
}

/** What to do with a request: a status to answer with, or an error to throw (a network failure). */
export type Fault = number | Error | { status: number; headers: Record<string, string> }

/**
 * A `fetch` over in-memory files. `files` maps a URL to its bytes and ETag; a URL that is not
 * there answers 404. `faults` is asked first for each request and may return a status or an error.
 */
export function fakeServer(files: Map<string, FakeEntry>) {
  const log: FakeRequest[] = []
  const state = {
    log,
    files,
    faults: undefined as ((request: FakeRequest) => Fault | undefined) | undefined,
    /** Answer a range request with the wrong number of bytes. */
    truncate: false,
    /** Ignore the Range header and answer 200 with the whole body. */
    ignoreRange: false,
    inFlight: 0,
    maxInFlight: 0,
    fetch: (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const header = new Headers(init?.headers).get('range')
      const match = header ? /^bytes=(\d+)-(\d+)$/.exec(header) : null
      const request: FakeRequest = { method, url }
      if (match) request.range = [Number(match[1]), Number(match[2])]
      log.push(request)
      state.inFlight++
      state.maxInFlight = Math.max(state.maxInFlight, state.inFlight)
      try {
        await new Promise((resolve) => setTimeout(resolve, 1))
        const fault = state.faults?.(request)
        if (fault instanceof Error) throw fault
        if (typeof fault === 'number') return new Response(null, { status: fault })
        if (fault) return new Response(null, { status: fault.status, headers: fault.headers })
        const entry = files.get(url)
        if (!entry) return new Response(null, { status: 404 })
        const base = {
          etag: entry.etag,
          'last-modified': 'Sat, 12 Sep 2026 19:48:27 GMT',
          'accept-ranges': 'bytes',
        }
        if (method === 'HEAD') {
          return new Response(null, {
            status: 200,
            headers: { ...base, 'content-length': String(entry.bytes.length) },
          })
        }
        if (!request.range || state.ignoreRange) {
          return new Response(entry.bytes.slice(), { status: 200, headers: base })
        }
        const [from, to] = request.range
        const end = Math.min(to, entry.bytes.length - 1)
        let body = entry.bytes.slice(from, end + 1)
        if (state.truncate) body = body.slice(0, Math.max(0, body.length - 1))
        return new Response(body, {
          status: 206,
          headers: { ...base, 'content-range': `bytes ${from}-${end}/${entry.bytes.length}` },
        })
      } finally {
        state.inFlight--
      }
    }) as typeof fetch,
  }
  return state
}
