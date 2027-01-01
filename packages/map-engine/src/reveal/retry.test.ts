import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BASEMAP_SOURCE } from '../labels/sources'
import { RETRY_FIRST_MS, RETRY_LAST_MS } from './again'
import { retryFailures } from './retry'
import { type RevealMap, watchFailedTiles } from './reveal'

type Listener = (event: object) => void

let online: (() => void) | undefined
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', {
    addEventListener: (_: string, listener: () => void) => {
      online = listener
    },
    removeEventListener: () => {
      online = undefined
    },
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** A map with one source, whose tile fails until `works` is set. */
function brokenMap(source = 'relief') {
  const listeners = new Set<Listener>()
  const tile = { state: 'errored', tileID: { key: 'a', canonical: { z: 1, x: 0, y: 0 } } }
  const state = { works: false, reads: 0 }
  const fail = (error = new Error('Failed to fetch')) => {
    tile.state = 'errored'
    for (const listener of listeners) listener({ sourceId: source, tile, error })
  }
  const failWhole = (error: Error) => {
    for (const listener of listeners) listener({ sourceId: source, error })
  }
  const load = vi.fn()
  const manager = {
    _sourceErrored: false,
    _source: { load },
    getTileByID: () => tile,
    _reloadTile: async () => {
      state.reads++
      if (state.works) tile.state = 'loaded'
      else fail()
    },
  }
  const map = {
    style: { tileManagers: { [source]: manager } },
    on: (_: string, listener: Listener) => listeners.add(listener),
    off: (_: string, listener: Listener) => listeners.delete(listener),
  } as unknown as RevealMap
  watchFailedTiles(map)
  return { map, state, fail, failWhole, load, manager }
}

it('asks again after a while, each time later, until it is read', async () => {
  const { map, state, fail } = brokenMap()
  retryFailures(map)
  fail()
  await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS - 1)
  expect(state.reads).toBe(0)
  await vi.advanceTimersByTimeAsync(1)
  expect(state.reads).toBe(1)
  await vi.advanceTimersByTimeAsync(2 * RETRY_FIRST_MS)
  expect(state.reads).toBe(2)
  // Never more than once in the longest wait, however long it lasts.
  await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
  expect(state.reads).toBeLessThan(16)
  state.works = true
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  const { reads } = state
  await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
  expect(state.reads).toBe(reads)
})

it('asks at once when the connection is back', async () => {
  const { map, state, fail } = brokenMap()
  retryFailures(map)
  fail()
  state.works = true
  online?.()
  expect(state.reads).toBe(1)
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(state.reads).toBe(1)
})

it('reads the description of a source again when that is what failed', () => {
  const { map, load, manager, state } = brokenMap()
  retryFailures(map)
  manager._sourceErrored = true
  online?.()
  expect(load).toHaveBeenCalledOnce()
  expect(state.reads).toBe(0)
})

it('leaves alone the names of an archive that does not exist', async () => {
  const { map, manager, load, failWhole } = brokenMap(BASEMAP_SOURCE)
  retryFailures(map)
  manager._sourceErrored = true
  failWhole(new Error('Bad response code: 404'))
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  online?.()
  expect(load).not.toHaveBeenCalled()
})

it('asks again for one tile of names that answered 404', () => {
  const { map, state, fail } = brokenMap(BASEMAP_SOURCE)
  retryFailures(map)
  fail(new Error('Bad response code: 404'))
  online?.()
  expect(state.reads).toBe(1)
})

it('starts with the short wait again at the next cut', async () => {
  const { map, state, fail } = brokenMap()
  retryFailures(map)
  fail()
  // The tries at 4, 12 and 28 s, and it is read at 60 s.
  await vi.advanceTimersByTimeAsync(40_000)
  state.works = true
  await vi.advanceTimersByTimeAsync(20_000)
  const { reads } = state
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS + 5000)
  fail()
  await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
  expect(state.reads).toBe(reads + 1)
})

it('stops with the map', async () => {
  const { map, state, fail } = brokenMap()
  const stop = retryFailures(map)
  fail()
  stop()
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(state.reads).toBe(0)
  expect(online).toBeUndefined()
})
