import { describe, expect, it } from 'vitest'
import { loadMapView, saveMapView } from './viewState'

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

const throwing = {
  getItem: () => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
}

describe('saved map view', () => {
  it('is Relief when nothing is saved', () => {
    expect(loadMapView(memoryStore())).toBe('relief')
  })

  it('round-trips each view', () => {
    const store = memoryStore()
    for (const view of ['slope', 'elevation', 'filter', 'relief'] as const) {
      saveMapView(view, store)
      expect(loadMapView(store)).toBe(view)
    }
  })

  it('keeps slope on for someone who had it saved before there were views', () => {
    expect(loadMapView(memoryStore({ 'ubac:layer:slope': '1' }))).toBe('slope')
    expect(loadMapView(memoryStore({ 'ubac:layer:slope': '0' }))).toBe('relief')
  })

  it('lets the saved view win over the old slope key', () => {
    const store = memoryStore({ 'ubac:layer:slope': '1', 'ubac:view': 'relief' })
    expect(loadMapView(store)).toBe('relief')
  })

  it('is Relief for an unknown value', () => {
    expect(loadMapView(memoryStore({ 'ubac:view': 'snow' }))).toBe('relief')
  })

  it('falls back to Relief and does not throw when storage is blocked', () => {
    expect(loadMapView(throwing)).toBe('relief')
    expect(() => saveMapView('slope', throwing)).not.toThrow()
    // With no storage given it reads `window.localStorage`, which can itself throw.
    expect(loadMapView()).toBe('relief')
    expect(() => saveMapView('slope')).not.toThrow()
  })
})
