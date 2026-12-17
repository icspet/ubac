import type { SlopeTileTiming, TileId } from './core'
import type { WorkerRequest, WorkerResponse } from './worker'

interface Pending {
  resolve: (png: ArrayBuffer) => void
  reject: (reason: unknown) => void
}

interface Slot {
  worker: Worker
  pending: Map<number, Pending>
}

export interface SlopeWorkerPool {
  /** Slope PNG for a tile. Resolves on the main thread without computing anything there. */
  run(tile: TileId, bytes: ArrayBuffer | undefined, signal?: AbortSignal): Promise<ArrayBuffer>
}

/**
 * A small pool of slope workers. Each tile goes to the least busy worker, its bytes are
 * transferred rather than copied, and an aborted tile is cancelled in the worker too.
 * `onTiming` gets the worker's per-step times plus `mainMs`, the time the main thread spent
 * posting the request and receiving the answer.
 */
export function createSlopeWorkerPool(
  size: number,
  onTiming: (timing: SlopeTileTiming, mainMs: number) => void,
): SlopeWorkerPool {
  let nextId = 0
  const mainCost = new Map<number, number>()
  const slots: Slot[] = Array.from({ length: size }, () => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const slot: Slot = { worker, pending: new Map() }
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      const start = performance.now()
      const job = slot.pending.get(data.id)
      slot.pending.delete(data.id)
      if (!job) return
      if ('error' in data) {
        job.reject(new Error(data.error))
        return
      }
      job.resolve(data.png)
      if (data.timing) {
        const mainMs = (mainCost.get(data.id) ?? 0) + (performance.now() - start)
        onTiming(data.timing, mainMs)
      }
      mainCost.delete(data.id)
    }
    return slot
  })

  return {
    run(tile, bytes, signal) {
      signal?.throwIfAborted()
      const slot = slots.reduce((a, b) => (b.pending.size < a.pending.size ? b : a))
      const id = nextId++
      return new Promise<ArrayBuffer>((resolve, reject) => {
        slot.pending.set(id, { resolve, reject })
        signal?.addEventListener(
          'abort',
          () => {
            if (!slot.pending.delete(id)) return
            mainCost.delete(id)
            slot.worker.postMessage({ type: 'cancel', id } satisfies WorkerRequest)
            reject(signal.reason)
          },
          { once: true },
        )
        const start = performance.now()
        const request: WorkerRequest = { type: 'tile', id, tile, bytes }
        slot.worker.postMessage(request, bytes ? [bytes] : [])
        mainCost.set(id, performance.now() - start)
      })
    },
  }
}
