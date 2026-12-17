import type { SlopeTileTiming, TileId } from './core'
import type { WorkerRequest, WorkerResponse } from './worker'

interface Pending {
  resolve: (png: ArrayBuffer) => void
  reject: (reason: unknown) => void
}

interface Slot {
  worker: Worker
  pending: Map<number, Pending>
  /** Requests posted and not yet answered, cancelled ones included: the worker is still on them. */
  busy: number
}

export interface SlopeWorkerPool {
  /** Slope PNG for a tile. Resolves on the main thread without computing anything there. */
  run(
    tile: TileId,
    bytes: ArrayBuffer | undefined,
    neighbours: (ArrayBuffer | undefined)[],
    signal?: AbortSignal,
  ): Promise<ArrayBuffer>
  /** Stops every worker and rejects what is still pending. */
  dispose(): void
}

export const slopeWorker = (): Worker =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })

/**
 * A small pool of slope workers, started on the first tile. Each tile goes to the least busy
 * worker, its bytes are transferred rather than copied, and an aborted tile is cancelled in the
 * worker too. A worker that crashes fails its pending tiles and is replaced.
 * `onTiming` gets the worker's per-step times plus `mainMs`, the time the main thread spent
 * posting the request and receiving the answer.
 */
export function createSlopeWorkerPool(
  size: number,
  onTiming: (timing: SlopeTileTiming, mainMs: number) => void,
  createWorker: () => Worker = slopeWorker,
): SlopeWorkerPool {
  let nextId = 0
  const mainCost = new Map<number, number>()
  let slots: Slot[] = []

  const settle = (slot: Slot, id: number) => {
    const job = slot.pending.get(id)
    slot.pending.delete(id)
    mainCost.delete(id)
    return job
  }

  const wire = (slot: Slot) => {
    const worker = slot.worker
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      const begin = performance.now()
      slot.busy = Math.max(0, slot.busy - 1)
      const posted = mainCost.get(data.id) ?? 0
      const job = settle(slot, data.id)
      if (!job) return
      if ('error' in data) {
        job.reject(new Error(data.error))
        return
      }
      job.resolve(data.png)
      if (data.timing) onTiming(data.timing, posted + (performance.now() - begin))
    }
    const crash = (event: Event) => {
      if (slot.worker !== worker) return
      worker.terminate()
      const failed = [...slot.pending.keys()]
      for (const id of failed)
        settle(slot, id)?.reject(new Error(`Slope worker failed: ${event.type}`))
      slot.worker = createWorker()
      slot.busy = 0
      wire(slot)
    }
    worker.onerror = crash
    worker.onmessageerror = crash
  }

  const ensure = () => {
    if (slots.length > 0) return slots
    slots = Array.from({ length: size }, () => {
      const slot: Slot = { worker: createWorker(), pending: new Map(), busy: 0 }
      wire(slot)
      return slot
    })
    return slots
  }

  return {
    run(tile, bytes, neighbours, signal) {
      signal?.throwIfAborted()
      const slot = ensure().reduce((a, b) => (b.busy < a.busy ? b : a))
      const id = nextId++
      return new Promise<ArrayBuffer>((resolve, reject) => {
        const onAbort = () => {
          if (!settle(slot, id)) return
          slot.worker.postMessage({ type: 'cancel', id } satisfies WorkerRequest)
          reject(signal?.reason)
        }
        signal?.addEventListener('abort', onAbort, { once: true })
        const done = () => signal?.removeEventListener('abort', onAbort)
        slot.pending.set(id, {
          resolve: (png) => {
            done()
            resolve(png)
          },
          reject: (reason) => {
            done()
            reject(reason)
          },
        })
        const begin = performance.now()
        const request: WorkerRequest = { type: 'tile', id, tile, bytes, neighbours }
        // At low zoom entries share one buffer, which may be listed for transfer only once.
        const transfer = [...new Set([bytes, ...neighbours])].filter((b) => b !== undefined)
        slot.worker.postMessage(request, transfer)
        slot.busy++
        mainCost.set(id, performance.now() - begin)
      })
    },
    dispose() {
      for (const slot of slots) {
        slot.worker.terminate()
        for (const id of [...slot.pending.keys()]) {
          settle(slot, id)?.reject(new Error('Slope worker pool disposed'))
        }
      }
      slots = []
    },
  }
}
