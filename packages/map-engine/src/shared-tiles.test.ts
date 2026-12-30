import { describe, expect, it, vi } from 'vitest'
import { shareTiles, type TileResponse } from './shared-tiles'

const tile = (size: number, fill = 7): TileResponse => ({ data: new Uint8Array(size).fill(fill) })
const signal = () => new AbortController().signal

/** A loader whose requests are answered by hand, and which records the signal of each. */
function manual() {
  const calls: {
    url: string
    signal: AbortSignal
    resolve: (t: TileResponse) => void
    reject: (e: Error) => void
  }[] = []
  const load = (url: string, s: AbortSignal) =>
    new Promise<TileResponse>((resolve, reject) => {
      calls.push({ url, signal: s, resolve, reject })
    })
  return { calls, load }
}

describe('shareTiles', () => {
  it('reads a tile once when two sources ask for it at the same time', async () => {
    const { calls, load } = manual()
    const get = shareTiles(load, 1000)
    const both = Promise.all([get('a', signal()), get('a', signal())])
    expect(calls).toHaveLength(1)
    calls[0]?.resolve(tile(10))
    const [one, two] = await both
    expect(one.data).toEqual(two.data)
  })

  it('gives each source its own copy, because MapLibre transfers the buffer to a worker', async () => {
    const load = vi.fn(async () => tile(10))
    const get = shareTiles(load, 1000)
    const first = await get('a', signal())
    structuredClone(first.data, { transfer: [first.data?.buffer as ArrayBuffer] })
    expect((await get('a', signal())).data).toEqual(new Uint8Array(10).fill(7))
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('drops the tile used longest ago when the limit is passed', async () => {
    const load = vi.fn(async () => tile(40))
    const get = shareTiles(load, 100)
    await get('a', signal())
    await get('b', signal())
    await get('a', signal())
    await get('c', signal())
    expect(load).toHaveBeenCalledTimes(3)
    await get('a', signal())
    expect(load).toHaveBeenCalledTimes(3)
    await get('b', signal())
    expect(load).toHaveBeenCalledTimes(4)
  })

  it('counts what was kept, what joined a read and what was read', async () => {
    const { calls, load } = manual()
    const get = shareTiles(load, 1000)
    const both = Promise.all([get('a', signal()), get('a', signal())])
    calls[0]?.resolve(tile(10))
    await both
    await get('a', signal())
    expect(get.counts).toEqual({ kept: 1, joined: 1, read: 1 })
  })

  it('does not keep a failed read, and passes its error on', async () => {
    const load = vi.fn(async () => tile(10)).mockRejectedValueOnce(new Error('Bad response: 503'))
    const get = shareTiles(load, 1000)
    await expect(get('a', signal())).rejects.toThrow('Bad response: 503')
    await expect(get('a', signal())).resolves.toEqual(tile(10))
  })

  it('goes on reading while one source still wants the tile', async () => {
    const { calls, load } = manual()
    const get = shareTiles(load, 1000)
    const leaves = new AbortController()
    const left = get('a', leaves.signal)
    const stays = get('a', signal())
    leaves.abort()
    await expect(left).rejects.toThrow(/abort/i)
    expect(calls[0]?.signal.aborted).toBe(false)
    calls[0]?.resolve(tile(10))
    await expect(stays).resolves.toEqual(tile(10))
  })

  it('stops the read when nobody wants the tile, and a later request starts a new one', async () => {
    const { calls, load } = manual()
    const get = shareTiles(load, 1000)
    const only = new AbortController()
    const left = get('a', only.signal)
    only.abort()
    await expect(left).rejects.toThrow(/abort/i)
    expect(calls[0]?.signal.aborted).toBe(true)
    const again = get('a', signal())
    // The aborted read ends late: it must not take the new one with it.
    calls[0]?.reject(new Error('aborted'))
    await Promise.resolve()
    const joined = get('a', signal())
    expect(calls).toHaveLength(2)
    calls[1]?.resolve(tile(10))
    await expect(Promise.all([again, joined])).resolves.toHaveLength(2)
  })

  it('does not keep the tile of a read that was given up', async () => {
    const { calls, load } = manual()
    const get = shareTiles(load, 1000)
    const only = new AbortController()
    const left = get('a', only.signal)
    only.abort()
    await expect(left).rejects.toThrow(/abort/i)
    const again = get('a', signal())
    calls[1]?.resolve(tile(10, 2))
    await again
    // The first read did not notice the abort and answers late, with an older tile.
    calls[0]?.resolve(tile(10, 1))
    await new Promise((resolve) => setTimeout(resolve))
    expect((await get('a', signal())).data).toEqual(new Uint8Array(10).fill(2))
    expect(calls).toHaveLength(2)
  })

  it('rejects at once a request that is already aborted, with no read', async () => {
    const load = vi.fn(async () => tile(10))
    await expect(shareTiles(load, 1000)('a', AbortSignal.abort())).rejects.toThrow(/abort/i)
    expect(load).not.toHaveBeenCalled()
  })

  it('passes a missing tile through', async () => {
    const get = shareTiles(async () => ({ data: null }), 1000)
    await expect(get('a', signal())).resolves.toEqual({ data: null })
  })
})

describe('a tile the loader says not to keep', () => {
  it('is read again by the next request', async () => {
    let reads = 0
    const load = shareTiles(async () => {
      reads++
      return { data: new Uint8Array([1]), keep: false }
    }, 1024)
    const signal = new AbortController().signal
    await load('a', signal)
    await load('a', signal)
    expect(reads).toBe(2)
  })
})
