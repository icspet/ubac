import { describe, expect, it, vi } from 'vitest'
import { createSlopeWorkerPool } from './pool'
import type { WorkerRequest, WorkerResponse } from './worker'

class FakeWorker {
  posted: WorkerRequest[] = []
  terminated = false
  onmessage: ((e: { data: WorkerResponse }) => void) | null = null
  onerror: ((e: Event) => void) | null = null
  onmessageerror: ((e: Event) => void) | null = null
  transfers: unknown[][] = []
  postMessage(message: WorkerRequest, transfer: unknown[] = []) {
    this.posted.push(message)
    this.transfers.push(transfer)
  }
  terminate() {
    this.terminated = true
  }
  reply(data: WorkerResponse) {
    this.onmessage?.({ data })
  }
  lastId() {
    const last = this.posted.at(-1)
    if (!last) throw new Error('nothing posted')
    return last.id
  }
}

function setup(size = 2) {
  const workers: FakeWorker[] = []
  const onTiming = vi.fn()
  const pool = createSlopeWorkerPool(size, onTiming, () => {
    const w = new FakeWorker()
    workers.push(w)
    return w as unknown as Worker
  })
  return { pool, workers, onTiming }
}

const tile = { z: 11, x: 1027, y: 755 }
const png = () => new ArrayBuffer(4)

describe('createSlopeWorkerPool', () => {
  it('starts no worker until the first tile', () => {
    const { pool, workers } = setup()
    expect(workers).toHaveLength(0)
    void pool.run(tile, new ArrayBuffer(8), [])
    expect(workers).toHaveLength(2)
  })

  it('transfers the tile and its neighbours to the worker', () => {
    const { pool, workers } = setup(1)
    const bytes = new ArrayBuffer(8)
    const neighbours = [new ArrayBuffer(8), undefined, new ArrayBuffer(8)]
    void pool.run(tile, bytes, neighbours)
    const posted = (workers[0] as FakeWorker).posted[0]
    expect(posted).toMatchObject({ type: 'tile', tile, bytes, neighbours })
    expect((workers[0] as FakeWorker).transfers[0]).toEqual([bytes, neighbours[0], neighbours[2]])
  })

  it('resolves with the PNG the worker sends back', async () => {
    const { pool, workers, onTiming } = setup(1)
    const out = png()
    const p = pool.run(tile, new ArrayBuffer(8), [])
    const w = workers[0] as FakeWorker
    w.reply({
      id: w.lastId(),
      png: out,
      timing: { decodeMs: 1, computeMs: 2, encodeMs: 3 },
    })
    await expect(p).resolves.toBe(out)
    expect(onTiming).toHaveBeenCalledOnce()
  })

  it('sends each tile to the least busy worker', () => {
    const { pool, workers } = setup(2)
    void pool.run(tile, undefined, [])
    void pool.run(tile, undefined, [])
    void pool.run(tile, undefined, [])
    expect(workers.map((w) => w.posted.length)).toEqual([2, 1])
  })

  it('counts a cancelled tile as busy until its worker answers', () => {
    const { pool, workers } = setup(2)
    const controller = new AbortController()
    void pool.run(tile, undefined, [], controller.signal).catch(() => {})
    controller.abort()
    void pool.run(tile, undefined, [])
    // The first worker is still decoding the cancelled tile, so the second one gets this.
    expect(workers.map((w) => w.posted.filter((m) => m.type === 'tile').length)).toEqual([1, 1])
  })

  it('cancels an aborted tile in its worker and ignores the late answer', async () => {
    const { pool, workers } = setup(1)
    const controller = new AbortController()
    const p = pool.run(tile, undefined, [], controller.signal)
    const w = workers[0] as FakeWorker
    const id = w.lastId()
    controller.abort()
    await expect(p).rejects.toBeDefined()
    expect(w.posted.at(-1)).toEqual({ type: 'cancel', id })
    expect(() => w.reply({ id, png: png(), timing: undefined })).not.toThrow()
  })

  it('rejects a tile the worker reports as failed', async () => {
    const { pool, workers } = setup(1)
    const p = pool.run(tile, undefined, [])
    const w = workers[0] as FakeWorker
    w.reply({ id: w.lastId(), error: 'decode failed' })
    await expect(p).rejects.toThrow('decode failed')
  })

  it('fails pending tiles when a worker crashes and replaces it', async () => {
    const { pool, workers } = setup(1)
    const p = pool.run(tile, undefined, [])
    const first = workers[0] as FakeWorker
    first.onerror?.(new Event('error'))
    await expect(p).rejects.toThrow('Slope worker failed')
    expect(first.terminated).toBe(true)
    expect(workers).toHaveLength(2)

    const out = png()
    const q = pool.run(tile, undefined, [])
    const second = workers[1] as FakeWorker
    second.reply({ id: second.lastId(), png: out, timing: undefined })
    await expect(q).resolves.toBe(out)
  })

  it('stops every worker and rejects pending tiles on dispose', async () => {
    const { pool, workers } = setup(2)
    const p = pool.run(tile, undefined, [])
    pool.dispose()
    await expect(p).rejects.toThrow('disposed')
    expect(workers.every((w) => w.terminated)).toBe(true)
  })
})
