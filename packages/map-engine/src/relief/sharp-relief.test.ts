import { describe, expect, it } from 'vitest'
import { followSharpRelief, HIDDEN_COLOUR, type SharpMap } from './sharp-relief'

function fakeMap() {
  const layout = new Map<string, unknown>([
    ['hillshade', 'visible'],
    ['hillshade-sharp', 'none'],
  ])
  const paint = new Map<string, unknown>([['hillshade hillshade-shadow-color', '#000000']])
  const listeners = new Map<string, (event: object) => void>()
  const map: SharpMap = {
    getPaintProperty: (layer, name) => paint.get(`${layer} ${name}`),
    getLayoutProperty: (layer) => layout.get(layer),
    setPaintProperty: (layer, name, value) => void paint.set(`${layer} ${name}`, value),
    setLayoutProperty: (layer, _name, value) => void layout.set(layer, value),
    on: (type, fn) => void listeners.set(type, fn),
    off: (type) => void listeners.delete(type),
  }
  return {
    map,
    layout,
    paint,
    listeners,
    shadow: () => paint.get('hillshade-sharp hillshade-shadow-color'),
    fire: (type: string, event: object = {}) => listeners.get(type)?.(event),
  }
}

describe('followSharpRelief', () => {
  it('reads the finer tiles unseen, and only then swaps the shading', () => {
    const { map, layout, fire, shadow } = fakeMap()
    followSharpRelief(map)
    fire('idle')
    expect(layout.get('hillshade-sharp')).toBe('visible')
    expect(layout.get('hillshade')).toBe('visible')
    expect(shadow()).toBe(HIDDEN_COLOUR)
    fire('idle')
    expect(layout.get('hillshade')).toBe('none')
    expect(shadow()).toBe('#000000')
  })

  it('goes back to the coarse shading for a flight, not for a hand on the map', () => {
    const { map, layout, fire } = fakeMap()
    followSharpRelief(map)
    fire('idle')
    fire('idle')
    fire('movestart', { originalEvent: {} })
    expect(layout.get('hillshade')).toBe('none')
    fire('movestart', { ubacFlight: {} })
    expect(layout.get('hillshade')).toBe('visible')
    expect(layout.get('hillshade-sharp')).toBe('none')
  })

  it('only stops drawing the coarse shading where the elevation colours share its tiles', () => {
    const { map, layout, fire, paint } = fakeMap()
    layout.set('elevation', 'visible')
    followSharpRelief(map)
    fire('idle')
    fire('idle')
    expect(layout.get('hillshade')).toBe('visible')
    expect(paint.get('hillshade hillshade-shadow-color')).toBe(HIDDEN_COLOUR)
    fire('movestart', { ubacFlight: {} })
    expect(paint.get('hillshade hillshade-shadow-color')).toBe('#000000')
  })

  it('changes the colours with no transition, which the 3D terrain would not draw', () => {
    const { map, fire, paint } = fakeMap()
    followSharpRelief(map)
    fire('idle')
    expect(paint.get('hillshade-sharp hillshade-shadow-color-transition')).toEqual({
      duration: 0,
      delay: 0,
    })
  })

  it('takes its listeners away', () => {
    const { map, listeners } = fakeMap()
    followSharpRelief(map)()
    expect(listeners.size).toBe(0)
  })
})
