import { describe, expect, it, vi } from 'vitest'
import { whenSourceRead } from './when-read'

function fakeMap() {
  const listeners = new Map<string, Set<() => void>>()
  const state = { source: true, loaded: false }
  return {
    state,
    fire: (type: string) => {
      for (const listener of [...(listeners.get(type) ?? [])]) listener()
    },
    listeners: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
    getSource: () => (state.source ? {} : undefined),
    isSourceLoaded: () => state.loaded,
    on: (type: string, fn: () => void) =>
      void listeners.set(type, (listeners.get(type) ?? new Set()).add(fn)),
    off: (type: string, fn: () => void) => void listeners.get(type)?.delete(fn),
  }
}

describe('whenSourceRead', () => {
  it('makes the change at once when nothing is being read', () => {
    const map = fakeMap()
    map.state.loaded = true
    const change = vi.fn()
    whenSourceRead(map, 'src', change)
    expect(change).toHaveBeenCalledTimes(1)
    expect(map.listeners()).toBe(0)
  })

  it.each(['sourcedata', 'error', 'idle'])('waits for the read that %s ends, once', (end) => {
    const map = fakeMap()
    const change = vi.fn()
    whenSourceRead(map, 'src', change)
    map.fire(end)
    expect(change).not.toHaveBeenCalled()
    map.state.loaded = true
    map.fire(end)
    map.fire(end)
    expect(change).toHaveBeenCalledTimes(1)
    expect(map.listeners()).toBe(0)
  })

  it('does not wait for a source that is gone', () => {
    const map = fakeMap()
    const change = vi.fn()
    whenSourceRead(map, 'src', change)
    map.state.source = false
    map.fire('idle')
    expect(change).toHaveBeenCalledTimes(1)
  })

  it('makes no change once stopped', () => {
    const map = fakeMap()
    const change = vi.fn()
    const stop = whenSourceRead(map, 'src', change)
    stop()
    map.state.loaded = true
    map.fire('sourcedata')
    expect(change).not.toHaveBeenCalled()
    expect(map.listeners()).toBe(0)
  })
})
