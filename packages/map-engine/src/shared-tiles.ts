/** What the PMTiles protocol answers for a tile. `data` is null when the archive has no such tile. */
export interface TileResponse {
  data: Uint8Array | null
  cacheControl?: string | null
  expires?: string | null
  /** False: the requests waiting get it, and the next one reads again. With `coarse`, a read failed. */
  keep?: boolean
  /** Set by the relief loader: the tile was upsampled from a coarser one. */
  coarse?: boolean
}

export type TileLoader = (url: string, signal: AbortSignal) => Promise<TileResponse>

/** Requests since the page opened. For the diagnostics panel. */
export interface TileCounts {
  /** Answered from what is kept. */
  kept: number
  /** Joined a read on its way. */
  joined: number
  read: number
}

export type SharedTiles = TileLoader & {
  counts: TileCounts
  /** A copy of a tile that is kept, or undefined. Never reads. */
  peek: (url: string) => TileResponse | undefined
  /** Called each time a tile is read and kept. Returns a function that unsubscribes. */
  onKeep: (listener: () => void) => () => void
}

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
export function shareTiles(load: TileLoader, maxBytes: number): SharedTiles {
  const pending = new Map<string, Pending>()
  // A Map keeps insertion order, so the first entry is the one used longest ago.
  const kept = new Map<string, TileResponse>()
  let bytes = 0
  const counts: TileCounts = { kept: 0, joined: 0, read: 0 }
  const listeners = new Set<() => void>()

  const keep = (url: string, tile: TileResponse) => {
    kept.set(url, tile)
    bytes += tile.data?.byteLength ?? 0
    for (const [oldest, { data }] of kept) {
      if (bytes <= maxBytes) break
      kept.delete(oldest)
      bytes -= data?.byteLength ?? 0
    }
    for (const listener of listeners) listener()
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

  const read: TileLoader = async (url, signal) => {
    signal.throwIfAborted()
    const hit = kept.get(url)
    if (hit) {
      counts.kept++
      kept.delete(url)
      kept.set(url, hit)
      return copy(hit)
    }
    const running = pending.get(url)
    counts[running ? 'joined' : 'read']++
    const entry = running ?? start(url)
    entry.waiting++
    const tile = await untilAborted(entry.promise, signal, () => {
      entry.waiting--
      if (entry.waiting > 0) return
      if (pending.get(url) === entry) pending.delete(url)
      entry.abort.abort()
    })
    return copy(tile)
  }
  return Object.assign(read, {
    counts,
    peek: (url: string) => {
      const hit = kept.get(url)
      return hit && copy(hit)
    },
    onKeep: (listener: () => void) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  })
}
