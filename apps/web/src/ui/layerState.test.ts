import { describe, expect, it } from 'vitest'
import { loadSlopeVisible, saveSlopeVisible } from './layerState'

function memoryStore() {
  const data = new Map<string, string>()
  return {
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

describe('slope layer state', () => {
  it('is off when nothing is saved', () => {
    expect(loadSlopeVisible(memoryStore())).toBe(false)
  })

  it('round-trips on and off', () => {
    const store = memoryStore()
    saveSlopeVisible(true, store)
    expect(loadSlopeVisible(store)).toBe(true)
    saveSlopeVisible(false, store)
    expect(loadSlopeVisible(store)).toBe(false)
  })

  it('treats unknown values as off', () => {
    expect(loadSlopeVisible({ getItem: () => 'maybe' })).toBe(false)
  })

  it('falls back to off and does not throw when storage throws', () => {
    expect(loadSlopeVisible(throwing)).toBe(false)
    expect(() => saveSlopeVisible(true, throwing)).not.toThrow()
  })
})
