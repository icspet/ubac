import { EtagMismatch, type RangeResponse, type Source } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { readHeadOnce } from './archive-head'

/** A file of 100 bytes, each with its own position as value after the "PM" of every archive. */
function file() {
  const reads: [number, number][] = []
  const state = { etag: 'a', fail: false, bad: false }
  const source: Source = {
    getKey: () => 'https://example.test/file.pmtiles',
    getBytes: async (offset, length, _signal, etag): Promise<RangeResponse> => {
      reads.push([offset, length])
      if (state.fail) throw new Error('Bad response code: 503')
      if (etag && etag !== state.etag) throw new EtagMismatch('changed')
      const all = Uint8Array.from({ length: 100 }, (_, i) => i)
      if (!state.bad) all.set([0x50, 0x4d])
      return { data: all.slice(offset, offset + length).buffer, etag: state.etag }
    },
  }
  return { reads, state, source }
}
const bytes = async (read: Promise<RangeResponse>) => [...new Uint8Array((await read).data)]

describe('readHeadOnce', () => {
  it('answers the reads inside the head from one read', async () => {
    const { reads, source } = file()
    const head = readHeadOnce(source, 32)
    const got = await Promise.all([
      bytes(head.getBytes(0, 4)),
      bytes(head.getBytes(10, 2)),
      bytes(head.getBytes(30, 2)),
    ])
    expect(got).toEqual([
      [0x50, 0x4d, 2, 3],
      [10, 11],
      [30, 31],
    ])
    expect(reads).toEqual([[0, 32]])
    expect(head.getKey()).toBe(source.getKey())
  })

  it('reads the rest of the file as asked', async () => {
    const { reads, source } = file()
    const head = readHeadOnce(source, 32)
    expect(await bytes(head.getBytes(31, 2))).toEqual([31, 32])
    expect(reads).toEqual([[31, 2]])
  })

  it('reads the head again after a failure', async () => {
    const { reads, state, source } = file()
    const head = readHeadOnce(source, 32)
    state.fail = true
    await expect(head.getBytes(0, 4)).rejects.toThrow('503')
    state.fail = false
    expect(await bytes(head.getBytes(0, 4))).toEqual([0x50, 0x4d, 2, 3])
    expect(reads).toHaveLength(2)
  })

  it('does not keep an answer that is no archive, like an error sent as text', async () => {
    const { reads, state, source } = file()
    const head = readHeadOnce(source, 32)
    state.bad = true
    // Handed on: PMTiles is who says what is wrong with it.
    expect(await bytes(head.getBytes(0, 4))).toEqual([0, 1, 2, 3])
    state.bad = false
    expect(await bytes(head.getBytes(0, 4))).toEqual([0x50, 0x4d, 2, 3])
    expect(reads).toHaveLength(2)
  })

  it('reads the head again once the file has changed', async () => {
    const { state, source } = file()
    const head = readHeadOnce(source, 32)
    await head.getBytes(0, 4)
    state.etag = 'b'
    await expect(head.getBytes(50, 4, undefined, 'a')).rejects.toThrow(EtagMismatch)
    expect((await head.getBytes(0, 4)).etag).toBe('b')
  })

  it('keeps the new head when an older read finds the change late', async () => {
    const { reads, state, source } = file()
    let late = () => {}
    const slow: Source = {
      ...source,
      async getBytes(offset, length, signal, etag) {
        if (offset === 60) await new Promise<void>((resolve) => (late = resolve))
        return source.getBytes(offset, length, signal, etag)
      },
    }
    const head = readHeadOnce(slow, 32)
    await head.getBytes(0, 4)
    const old = head.getBytes(60, 4, undefined, 'a')
    state.etag = 'b'
    await expect(head.getBytes(50, 4, undefined, 'a')).rejects.toThrow(EtagMismatch)
    await head.getBytes(0, 4)
    late()
    await expect(old).rejects.toThrow(EtagMismatch)
    await head.getBytes(0, 4)
    expect(reads.filter(([offset]) => offset === 0)).toHaveLength(2)
  })

  it('keeps the new head when the one it replaced turns out to be no archive', async () => {
    const { reads, state, source } = file()
    let release = () => {}
    let first = true
    const slow: Source = {
      ...source,
      async getBytes(offset, length, signal, etag) {
        if (offset !== 0 || !first) return source.getBytes(offset, length, signal, etag)
        first = false
        state.bad = true
        const answer = await source.getBytes(offset, length, signal, etag)
        state.bad = false
        await new Promise<void>((resolve) => (release = resolve))
        return answer
      },
    }
    const head = readHeadOnce(slow, 32)
    const old = head.getBytes(0, 4)
    await expect(head.getBytes(50, 4, undefined, 'z')).rejects.toThrow(EtagMismatch)
    await head.getBytes(0, 4)
    release()
    await old
    await head.getBytes(0, 4)
    expect(reads.filter(([offset]) => offset === 0)).toHaveLength(2)
  })

  it('refuses a read that expects another version of the file', async () => {
    const { source } = file()
    const head = readHeadOnce(source, 32)
    await expect(head.getBytes(10, 2, undefined, 'old')).rejects.toThrow(EtagMismatch)
  })

  it('gives up one read without stopping the others', async () => {
    const { reads, source } = file()
    const head = readHeadOnce(source, 32)
    const abort = new AbortController()
    const left = head.getBytes(0, 4, abort.signal)
    const stays = head.getBytes(0, 4)
    abort.abort()
    await expect(left).rejects.toThrow(/abort/i)
    expect(await bytes(stays)).toEqual([0x50, 0x4d, 2, 3])
    expect(reads).toHaveLength(1)
  })
})
