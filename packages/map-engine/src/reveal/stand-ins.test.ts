import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { shareTiles, type TileResponse } from '../shared-tiles'
import { RETRY_FIRST_MS, retryFailures } from './retry'
import type { RevealMap } from './reveal'
import { isStandIn, noteStandIn } from './stand-ins'

const URL = 'ubac-relief://13/1/2'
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

/** A map that draws one tile, which reads as `state.answer` says. */
async function mapWith(answer: TileResponse) {
  const state: { answer: TileResponse | Error } = { answer }
  const load = shareTiles(async () => {
    if (state.answer instanceof Error) throw state.answer
    return state.answer
  }, 100)
  const draw = async () => noteStandIn(URL, await load(URL, new AbortController().signal), load)
  const reload = vi.fn(draw)
  const manager = {
    _source: { tiles: ['ubac-relief://{z}/{x}/{y}'] },
    _inViewTiles: {
      getAllTiles: () => [{ tileID: { key: 'a', canonical: { z: 13, x: 1, y: 2 } } }],
    },
    _reloadTile: reload,
  }
  const map = { style: { tileManagers: { relief: manager } }, on: vi.fn(), off: vi.fn() }
  const stop = retryFailures(map as unknown as RevealMap)
  await draw()
  return { state, reload, stop }
}

it('draws the tile again once its finest data can be read', async () => {
  const { state, reload, stop } = await mapWith(COARSE)
  expect(isStandIn(URL)).toBe(true)
  state.answer = FINE
  online()
  await vi.advanceTimersByTimeAsync(0)
  expect(reload).toHaveBeenCalledExactlyOnceWith('a', 'reloading')
  expect(isStandIn(URL)).toBe(false)
  await vi.advanceTimersByTimeAsync(10 * RETRY_FIRST_MS)
  expect(reload).toHaveBeenCalledOnce()
  stop()
})

it('leaves what is drawn while it cannot be read, and tries later by itself', async () => {
  const { state, reload, stop } = await mapWith(COARSE)
  // Not even the coarser one: asked for by the map, it would take the ground away.
  state.answer = new Error('Failed to fetch')
  await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS)
  state.answer = COARSE
  await vi.advanceTimersByTimeAsync(2 * RETRY_FIRST_MS)
  expect(reload).not.toHaveBeenCalled()
  state.answer = FINE
  await vi.advanceTimersByTimeAsync(4 * RETRY_FIRST_MS)
  expect(reload).toHaveBeenCalledOnce()
  stop()
})

it('asks nothing for ground that has no finer data', async () => {
  const { reload, stop } = await mapWith({ ...COARSE, keep: true })
  expect(isStandIn(URL)).toBe(false)
  online()
  await vi.advanceTimersByTimeAsync(10 * RETRY_FIRST_MS)
  expect(reload).not.toHaveBeenCalled()
  stop()
})
