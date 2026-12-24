import { describe, expect, it, vi } from 'vitest'
import { HILLSHADE_SOURCE, SHARP_SOURCE } from '../style'
import { redrawTileEdges } from './tile-edges'

function fakeMap(sources = [HILLSHADE_SOURCE, SHARP_SOURCE]) {
  const listeners = new Map<string, (event: object) => void>()
  const setFeatureState = vi.fn()
  return {
    setFeatureState,
    listeners,
    getSource: (id: string) => (sources.includes(id) ? {} : undefined),
    on: (type: string, fn: (event: object) => void) => void listeners.set(type, fn),
    off: (type: string) => void listeners.delete(type),
    fire: (type: string, event: object = {}) => listeners.get(type)?.(event),
  }
}

describe('redrawTileEdges', () => {
  it('draws again once, and only at rest, when shading tiles came', () => {
    const map = fakeMap()
    redrawTileEdges(map)
    map.fire('sourcedata', { sourceId: HILLSHADE_SOURCE, tile: {} })
    map.fire('sourcedata', { sourceId: HILLSHADE_SOURCE, tile: {} })
    expect(map.setFeatureState).not.toHaveBeenCalled()
    map.fire('idle')
    // The redraw ends in another rest: it must not start one more.
    map.fire('idle')
    expect(map.setFeatureState).toHaveBeenCalledTimes(1)
  })

  it('changes the state each time, or MapLibre would keep the picture', () => {
    const map = fakeMap()
    redrawTileEdges(map)
    for (let i = 0; i < 2; i++) {
      map.fire('sourcedata', { sourceId: SHARP_SOURCE, tile: {} })
      map.fire('idle')
    }
    const [first, second] = map.setFeatureState.mock.calls
    expect(first?.[0]).toEqual({ source: SHARP_SOURCE, id: 0 })
    expect(second?.[1]).not.toEqual(first?.[1])
  })

  it('does nothing for other sources, for a source that is gone, or once stopped', () => {
    const map = fakeMap([])
    const stop = redrawTileEdges(map)
    map.fire('sourcedata', { sourceId: 'ubac-slope', tile: {} })
    map.fire('sourcedata', { sourceId: HILLSHADE_SOURCE })
    map.fire('sourcedata', { sourceId: HILLSHADE_SOURCE, tile: {} })
    map.fire('idle')
    expect(map.setFeatureState).not.toHaveBeenCalled()
    stop()
    expect(map.listeners.size).toBe(0)
  })
})
