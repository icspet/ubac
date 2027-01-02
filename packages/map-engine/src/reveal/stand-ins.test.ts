import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shareTiles, type TileResponse } from '../shared-tiles'
import { RETRY_FIRST_MS, RETRY_LAST_MS } from './again'
import { retryFailures } from './retry'
import type { RevealMap } from './reveal'
import { noteStandIn } from './stand-ins'

/** Another tile for each test: what was noted of one stays noted. */
let x = 0
const COARSE: TileResponse = { data: new Uint8Array([1]), coarse: true, keep: false }
const FINE: TileResponse = { data: new Uint8Array([2]), keep: false }

let online: () => void = () => {}
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', {
    addEventListener: (_: string, listener: () => void) => (online = listener),
    removeEventListener: () => {},
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/**
 * A map whose sources draw the same tile, which reads as `state.answer` says, in `state.ms`.
 * `state.away`: the tile is out of view.
 */
async function mapWith(answer: TileResponse, sources = ['relief']) {
  const url = `ubac-relief://13/${++x}/2`
  const canonical = { z: 13, x, y: 2 }
  const state = { answer: answer as TileResponse | Error, ms: 0, away: false, reads: 0 }
  const load = shareTiles(async () => {
    state.reads++
    if (state.ms) await new Promise((resolve) => setTimeout(resolve, state.ms))
    if (state.answer instanceof Error) throw state.answer
    return state.answer
  }, 100)
  const draw = async () => noteStandIn(url, await load(url, new AbortController().signal), load)
  const reloads = sources.map(() => vi.fn(draw))
  const managers = sources.map((source, i) => {
    const tile = { tileID: { key: 'a', canonical } }
    const manager = {
      _source: { tiles: ['ubac-relief://{z}/{x}/{y}'] },
      _inViewTiles: { getAllTiles: () => (state.away ? [] : [tile]) },
      _reloadTile: reloads[i],
    }
    return [source, manager]
  })
  const idle = new Set<() => void>()
  const map = {
    style: { tileManagers: Object.fromEntries(managers) },
    on: (type: string, listener: () => void) => type === 'idle' && idle.add(listener),
    off: (_: string, listener: () => void) => idle.delete(listener),
  }
  const stop = retryFailures(map as unknown as RevealMap)
  await draw()
  const settle = () => {
    for (const listener of idle) listener()
  }
  settle()
  return { state, reloads, settle, stop }
}

it('draws the tile again once its finest data can be read, in every source', async () => {
  const { state, reloads, settle, stop } = await mapWith(COARSE, ['terrain', 'hillshade'])
  state.answer = FINE
  online()
  await vi.advanceTimersByTimeAsync(0)
  settle()
  await vi.advanceTimersByTimeAsync(10 * RETRY_FIRST_MS)
  for (const reload of reloads) expect(reload).toHaveBeenCalledExactlyOnceWith('a', 'reloading')
  stop()
})

it('leaves what is drawn while it cannot be read, and tries later by itself', async () => {
  const { state, reloads, stop } = await mapWith(COARSE)
  // Not even the coarser one: asked for by the map, it would take the ground away.
  state.answer = new Error('Failed to fetch')
  await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
  state.answer = COARSE
  await vi.advanceTimersByTimeAsync(2 * RETRY_FIRST_MS)
  expect(reloads[0]).not.toHaveBeenCalled()
  state.answer = FINE
  await vi.advanceTimersByTimeAsync(4 * RETRY_FIRST_MS)
  expect(reloads[0]).toHaveBeenCalledOnce()
  stop()
})

it('draws again a tile that was out of view when the rest were', async () => {
  const { state, reloads, settle, stop } = await mapWith(COARSE)
  state.answer = FINE
  state.away = true
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(reloads[0]).not.toHaveBeenCalled()
  state.away = false
  settle()
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(reloads[0]).toHaveBeenCalledOnce()
  stop()
})

it('draws again a tile that left the view while it was read', async () => {
  const { state, reloads, settle, stop } = await mapWith(COARSE)
  state.answer = FINE
  state.ms = 10_000
  online()
  state.away = true
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(reloads[0]).not.toHaveBeenCalled()
  state.away = false
  settle()
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(reloads[0]).toHaveBeenCalledOnce()
  stop()
})

it('does not ask twice for a tile that is being read', async () => {
  const { state, reloads, settle, stop } = await mapWith(COARSE)
  state.answer = FINE
  state.ms = 3 * RETRY_FIRST_MS
  online()
  settle()
  await vi.advanceTimersByTimeAsync(2 * RETRY_FIRST_MS)
  settle()
  await vi.advanceTimersByTimeAsync(RETRY_LAST_MS)
  expect(reloads[0]).toHaveBeenCalledOnce()
  stop()
})

it('asks less and less often, also when each read takes long to fail', async () => {
  const { state, stop } = await mapWith(COARSE)
  state.ms = 10_000
  state.answer = new Error('Timed out')
  await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
  expect(state.reads).toBeLessThan(15)
  stop()
  const { reads } = state
  await vi.advanceTimersByTimeAsync(10 * RETRY_LAST_MS)
  expect(state.reads).toBe(reads)
})

it('asks nothing for ground that has no finer data', async () => {
  const { state, settle, stop } = await mapWith({ ...COARSE, keep: true })
  online()
  settle()
  await vi.advanceTimersByTimeAsync(10 * RETRY_FIRST_MS)
  expect(state.reads).toBe(1)
  stop()
})

it('leaves alone a source with no addresses, as the image of the sun', () => {
  const idle: (() => void)[] = []
  const tile = { tileID: { key: 'a', canonical: { z: 1, x: 0, y: 0 } } }
  const image = { _source: { tiles: { 0: tile } }, _inViewTiles: { getAllTiles: () => [tile] } }
  const stop = retryFailures({
    style: { tileManagers: { sun: image } },
    on: (type: string, listener: () => void) => type === 'idle' && idle.push(listener),
    off: () => {},
  } as unknown as RevealMap)
  expect(idle).toHaveLength(1)
  expect(() => idle[0]?.()).not.toThrow()
  stop()
})
