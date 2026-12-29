import { describe, expect, it } from 'vitest'
import { type ContextMap, watchContext } from './context'

function fakeMap(terrain: object | null) {
  const listeners = new Map<string, Set<() => void>>()
  const said: string[] = []
  const map: ContextMap = {
    getTerrain: () => terrain,
    setTerrain: (next) => said.push(next ? 'relief on' : 'relief off'),
    on: (type, listener) =>
      listeners.set(type, (listeners.get(type) ?? new Set<() => void>()).add(listener)),
    off: (type, listener) => listeners.get(type)?.delete(listener),
  }
  const fire = (type: string) => {
    for (const listener of [...(listeners.get(type) ?? [])]) listener()
  }
  const stop = watchContext(map, {
    onLost: () => said.push('lost'),
    onBack: () => said.push('back'),
  })
  return { said, fire, stop }
}

describe('watchContext', () => {
  it('makes the relief again once the style is rebuilt, and only then says it is back', () => {
    const { said, fire } = fakeMap({ source: 'terrain' })
    fire('webglcontextlost')
    fire('webglcontextrestored')
    expect(said).toEqual(['lost'])
    fire('style.load')
    expect(said).toEqual(['lost', 'relief off', 'relief on', 'back'])
  })

  it('leaves a flat map flat', () => {
    const { said, fire } = fakeMap(null)
    fire('webglcontextlost')
    fire('webglcontextrestored')
    fire('style.load')
    expect(said).toEqual(['lost', 'back'])
  })

  it('waits for the last context when one is lost before its style is rebuilt', () => {
    const { said, fire } = fakeMap(null)
    fire('webglcontextlost')
    fire('webglcontextrestored')
    fire('webglcontextlost')
    fire('style.load')
    expect(said).toEqual(['lost', 'lost'])
  })

  it('does nothing for the first style, nor after it stops', () => {
    const { said, fire, stop } = fakeMap({ source: 'terrain' })
    fire('style.load')
    stop()
    fire('webglcontextlost')
    expect(said).toEqual([])
  })
})
