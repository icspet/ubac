/** What the PMTiles protocol answers for a tile. `data` is null when the archive has no such tile. */
export interface TileResponse {
  data: Uint8Array | null
  cacheControl?: string | null
  expires?: string | null
  /** False: the requests waiting get it, and the next one reads again. */
  keep?: boolean
}

export type TileLoader = (url: string, signal: AbortSignal) => Promise<TileResponse>

interface Pending {
  promise: Promise<TileResponse>
  abort: AbortController
  /** Requests still waiting for the read. */
  waiting: number
}

/** Rejects with the signal's reason when it aborts; until then, follows `promise`. */
function untilAborted<T>(promise: Promise<T>, signal: AbortSignal, onAbort: () => void) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => {
      onAbort()
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

/**
 * Wraps a tile loader so that a tile two sources ask for is read once. The 3D terrain and the
 * hillshade are separate sources over the same archive, and MapLibre shares nothing between
 * sources. Requests that overlap share one read, and the last `maxBytes` of tiles are kept for a
 * source that asks later. The read stops only when every request for it is aborted. A failed read
 * is not kept.
 */
export function shareTiles(load: TileLoader, maxBytes: number): TileLoader {
  const pending = new Map<string, Pending>()
  // A Map keeps insertion order, so the first entry is the one used longest ago.
  const kept = new Map<string, TileResponse>()
  let bytes = 0

  const keep = (url: string, tile: TileResponse) => {
    kept.set(url, tile)
    bytes += tile.data?.byteLength ?? 0
    for (const [oldest, { data }] of kept) {
      if (bytes <= maxBytes) break
      kept.delete(oldest)
      bytes -= data?.byteLength ?? 0
    }
  }

  /** A copy: MapLibre may transfer the buffer to a worker, which empties the one it was given. */
  const copy = (tile: TileResponse): TileResponse => ({ ...tile, data: tile.data?.slice() ?? null })

  const start = (url: string): Pending => {
    const abort = new AbortController()
    const forget = () => {
      if (pending.get(url) === entry) pending.delete(url)
    }
    const promise = load(url, abort.signal).then(
      (tile) => {
        // A read that nobody waits for any more has been replaced or given up: do not keep it.
        if (pending.get(url) === entry && tile.keep !== false) keep(url, tile)
        forget()
        return tile
      },
      (error: unknown) => {
        forget()
        throw error
      },
    )
    const entry: Pending = { promise, abort, waiting: 0 }
    pending.set(url, entry)
    return entry
  }

  return async (url, signal) => {
    signal.throwIfAborted()
    const hit = kept.get(url)
    if (hit) {
      kept.delete(url)
      kept.set(url, hit)
      return copy(hit)
    }
    const entry = pending.get(url) ?? start(url)
    entry.waiting++
    const tile = await untilAborted(entry.promise, signal, () => {
      entry.waiting--
      if (entry.waiting > 0) return
      if (pending.get(url) === entry) pending.delete(url)
      entry.abort.abort()
    })
    return copy(tile)
  }
}
