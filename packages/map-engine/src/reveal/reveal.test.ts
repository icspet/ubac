import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ColourState, createReveal, type RevealMap, watchFailedTiles } from './reveal'

function fakeMap() {
  const paint = new Map<string, unknown>()
  const listeners = new Map<string, Set<(event: object) => void>>()
  const state = { loaded: false, moving: false, layers: new Set(['slope']) }
  /** The keys of the tiles asked for again. */
  const retried: string[] = []
  const tiles = new Map<string, object>()
  const manager = {
    getTileByID: (key: string) => tiles.get(key),
    _reloadTile: (key: string) => void retried.push(key),
  }
  const map: RevealMap = {
    style: { tileManagers: { src: manager } },
    getLayer: (id) => (state.layers.has(id) ? {} : undefined),
    getPaintProperty: (layer, name) => paint.get(`${layer} ${name}`),
    setPaintProperty: (layer, name, value) => void paint.set(`${layer} ${name}`, value),
    getSource: () => ({}),
    isSourceLoaded: () => state.loaded,
    isMoving: () => state.moving,
    triggerRepaint: () => {},
    on: (type, fn) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(fn))
    },
    off: (type, fn) => void listeners.get(type)?.delete(fn),
  }
  const fire = (type: string, event: object = {}) => {
    for (const fn of listeners.get(type) ?? []) fn(event)
  }
  return {
    map,
    state,
    fire,
    retried,
    /** A tile of `src` in the view that has failed. */
    failedTile: (key: string) => {
      const tile = { state: 'errored', tileID: { key } }
      tiles.set(key, tile)
      return tile
    },
    opacity: (layer = 'slope') => paint.get(`${layer} raster-opacity`),
    listeners: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
  }
}

const options = { source: 'src', layers: [['slope', 'raster-opacity']] as const }

describe('reveal', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const start = (fade?: (change: () => void) => () => void) => {
    const fake = fakeMap()
    const seen: ColourState[] = []
    const reveal = createReveal(fake.map, {
      ...options,
      ...(fade && { fade }),
      limitMs: 2000,
      onChange: (state) => seen.push(state),
    })
    return { ...fake, seen, reveal }
  }

  it('holds the colours until the whole view is there, then shows them at once', () => {
    const { reveal, state, fire, opacity, seen } = start()
    reveal.hold()
    expect(opacity()).toBe(0)
    expect(seen).toEqual(['loading'])
    fire('render')
    expect(opacity()).toBe(0)
    state.loaded = true
    fire('render')
    expect(opacity()).toBeUndefined()
    expect(seen).toEqual(['loading', 'shown'])
  })

  it('shows the colours of a rebuilt style when the limit ran out without the graphics', () => {
    const { reveal, map, state, fire, opacity } = start()
    map.setPaintProperty('slope', 'raster-opacity', 0.7)
    reveal.hold()
    fire('webglcontextlost')
    state.layers.clear()
    vi.advanceTimersByTime(2000)
    // The map takes its size again before the style is there.
    fire('movestart')
    fire('moveend')
    state.layers.add('slope')
    expect(opacity()).toBe(0)
    fire('style.load')
    expect(opacity()).toBe(0.7)
  })

  it('goes on holding the colours of a rebuilt style until they are all there', () => {
    const { reveal, map, state, fire, opacity } = start()
    map.setPaintProperty('slope', 'raster-opacity', 0.7)
    reveal.hold()
    fire('webglcontextlost')
    fire('style.load')
    expect(opacity()).toBe(0)
    state.loaded = true
    fire('render')
    expect(opacity()).toBe(0.7)
  })

  it('does not open before a frame has asked for the tiles', () => {
    const { reveal, state, fire, opacity } = start()
    state.loaded = true
    reveal.hold()
    fire('sourcedata')
    expect(opacity()).toBe(0)
    fire('render')
    expect(opacity()).toBeUndefined()
  })

  it('shows what there is after the limit, and goes on saying it loads', () => {
    const { reveal, fire, opacity, state, seen } = start()
    reveal.hold()
    fire('render')
    vi.advanceTimersByTime(1999)
    expect(opacity()).toBe(0)
    vi.advanceTimersByTime(1)
    expect(opacity()).toBeUndefined()
    expect(seen).toEqual(['loading'])
    state.loaded = true
    fire('render')
    expect(seen).toEqual(['loading', 'shown'])
  })

  it('counts the limit from the end of a flight', () => {
    const { reveal, state, fire, opacity } = start()
    state.moving = true
    fire('movestart', { ubacFlight: {} })
    fire('render')
    vi.advanceTimersByTime(10_000)
    expect(opacity()).toBe(0)
    state.loaded = true
    fire('render')
    expect(opacity()).toBe(0)
    state.moving = false
    fire('moveend')
    fire('render')
    expect(opacity()).toBeUndefined()
    reveal.destroy()
  })

  it('tells where a flight goes, so its colours can be asked for on the way', () => {
    const fake = fakeMap()
    const onFlight = vi.fn()
    createReveal(fake.map, { ...options, limitMs: 1, onChange: () => {}, onFlight })
    fake.fire('movestart', { ubacFlight: { zoom: 11 } })
    expect(onFlight).toHaveBeenCalledWith({ zoom: 11 })
  })

  it('hides nothing when the map is moved by hand, and a hand opens a held view', () => {
    const { reveal, fire, opacity } = start()
    fire('movestart', { originalEvent: {} })
    expect(opacity()).toBeUndefined()
    reveal.hold()
    fire('movestart', { originalEvent: {} })
    expect(opacity()).toBeUndefined()
  })

  describe('when what the colours show changes', () => {
    const pan = { originalEvent: {} }

    it('keeps them hidden from a hand and past the limit until the source has read it', () => {
      const { reveal, state, fire, opacity, seen } = start()
      reveal.hold(true)
      fire('render')
      fire('movestart', pan)
      state.moving = true
      fire('render')
      expect(opacity()).toBe(0)
      state.moving = false
      fire('moveend', pan)
      fire('render')
      vi.advanceTimersByTime(60_000)
      expect(opacity()).toBe(0)
      expect(seen).toEqual(['loading'])
      state.loaded = true
      fire('sourcedata')
      expect(opacity()).toBeUndefined()
      expect(seen).toEqual(['loading', 'shown'])
    })

    it('still waits when the view is held again for another reason', () => {
      const { reveal, fire, opacity } = start()
      reveal.hold(true)
      reveal.hold()
      fire('movestart', pan)
      expect(opacity()).toBe(0)
    })

    it('opens to a hand again once the source has read it', () => {
      const { reveal, state, fire, opacity } = start()
      reveal.hold(true)
      // Read while a hand is on the map.
      state.moving = true
      state.loaded = true
      fire('render')
      expect(opacity()).toBe(0)
      fire('movestart', pan)
      expect(opacity()).toBeUndefined()
    })

    it('shows the rest, and says incomplete, when a tile cannot be read', () => {
      const { reveal, state, fire, opacity, seen, failedTile } = start()
      reveal.hold(true)
      fire('render')
      const tile = failedTile('a')
      // MapLibre counts a failed tile as loaded and draws nothing there.
      state.loaded = true
      fire('error', { sourceId: 'src', tile })
      expect(opacity()).toBeUndefined()
      expect(seen).toEqual(['loading', 'incomplete'])
    })

    it('waits for what else the view needs before taking the source as read', () => {
      const { reveal, state, fire, opacity } = start()
      reveal.wait(true)
      reveal.hold(true)
      state.loaded = true
      fire('render')
      vi.advanceTimersByTime(2000)
      expect(opacity()).toBe(0)
      reveal.wait(false)
      fire('render')
      expect(opacity()).toBeUndefined()
    })

    it('leaves the opacity as it found it when the view is left first', () => {
      const { reveal, opacity } = start()
      reveal.hold(true)
      reveal.destroy()
      expect(opacity()).toBeUndefined()
    })
  })

  it('brings them in under a fade, and drops the fade when the map moves', () => {
    const stop = vi.fn()
    let change = () => {}
    const { reveal, state, fire, opacity } = start((c) => {
      change = c
      return stop
    })
    reveal.hold()
    state.loaded = true
    fire('render')
    // The fade decides when the colours change, under its picture of the map.
    expect(opacity()).toBe(0)
    change()
    expect(opacity()).toBeUndefined()
    fire('movestart', { originalEvent: {} })
    expect(stop).toHaveBeenCalled()
  })

  it('shows the colours at once when a hand stops a fade that has not begun', () => {
    const { reveal, state, fire, opacity } = start(() => () => {})
    reveal.hold()
    state.loaded = true
    fire('render')
    fire('movestart', { originalEvent: {} })
    expect(opacity()).toBeUndefined()
  })

  it('waits for what else the view needs, and for the map to take it in', () => {
    const { reveal, state, fire, opacity } = start()
    reveal.wait(true)
    reveal.hold()
    state.loaded = true
    fire('render')
    expect(opacity()).toBe(0)
    // MapLibre reads the tiles again only at the next frame: until then they still look loaded.
    reveal.wait(false)
    expect(opacity()).toBe(0)
    state.loaded = false
    fire('render')
    expect(opacity()).toBe(0)
    state.loaded = true
    fire('sourcedata')
    expect(opacity()).toBeUndefined()
  })

  it('goes on saying it loads after the limit until the map takes in what arrived', () => {
    const { reveal, state, fire, seen } = start()
    reveal.wait(true)
    reveal.hold()
    state.loaded = true
    fire('render')
    vi.advanceTimersByTime(2000)
    reveal.wait(false)
    expect(seen).toEqual(['loading'])
    fire('render')
    expect(seen).toEqual(['loading', 'shown'])
  })

  it('says it is done only once the change under the fade is made', () => {
    let change = () => {}
    const { reveal, state, fire, seen } = start((c) => {
      change = c
      return () => {}
    })
    reveal.hold()
    state.loaded = true
    fire('render')
    fire('render')
    expect(seen).toEqual(['loading'])
    change()
    expect(seen).toEqual(['loading', 'shown'])
  })

  it('says the colours are incomplete when a tile fails, never that they are shown', () => {
    const { reveal, state, fire, seen } = start()
    reveal.hold()
    fire('render')
    vi.advanceTimersByTime(2000)
    // The last tile fails: no `sourcedata` and no frame follow.
    state.loaded = true
    fire('error', { sourceId: 'src' })
    expect(seen).toEqual(['loading', 'incomplete'])
    reveal.hold()
    fire('render')
    expect(seen).toEqual(['loading', 'incomplete', 'loading', 'incomplete'])
    fire('movestart', { ubacFlight: {} })
    state.moving = false
    fire('moveend')
    fire('render')
    expect(seen.at(-1)).toBe('shown')
  })

  const pan = { originalEvent: {} }

  it('says a failed tile is missing until it is there or has left the view', () => {
    for (const end of [{ state: 'loaded' }, { aborted: true }]) {
      const { reveal, state, fire, seen, retried, failedTile } = start()
      reveal.hold()
      const tile = failedTile('a')
      state.loaded = true
      fire('error', { sourceId: 'src', tile })
      fire('render')
      // A flight does not forget a tile that is still blank.
      fire('movestart', { ubacFlight: {} })
      fire('moveend')
      fire('render')
      expect(seen.at(-1)).toBe('incomplete')
      expect(retried).toEqual([])
      fire('movestart', pan)
      fire('moveend', pan)
      expect(retried).toEqual(['a'])
      Object.assign(tile, end)
      fire('sourcedata')
      expect(seen.at(-1)).toBe('shown')
      reveal.destroy()
    }
  })

  it('knows of a tile that failed before the view was picked, and asks for it again', () => {
    const fake = fakeMap()
    watchFailedTiles(fake.map)
    fake.fire('error', { sourceId: 'src', tile: fake.failedTile('a') })
    const seen: ColourState[] = []
    const onChange = (state: ColourState) => seen.push(state)
    const reveal = createReveal(fake.map, { ...options, limitMs: 2000, onChange })
    reveal.hold()
    expect(fake.retried).toEqual(['a'])
    fake.state.loaded = true
    fake.fire('render')
    expect(seen.at(-1)).toBe('incomplete')
  })

  it('keeps the warning, and throws nothing, where MapLibre has no way to ask again', () => {
    for (const style of [{}, { tileManagers: {} }, { tileManagers: { src: {} } }]) {
      const fake = fakeMap()
      fake.map.style = style
      const seen: ColourState[] = []
      const onChange = (state: ColourState) => seen.push(state)
      const reveal = createReveal(fake.map, { ...options, limitMs: 2000, onChange })
      fake.state.loaded = true
      fake.fire('error', { sourceId: 'src', tile: fake.failedTile('a') })
      expect(() => reveal.retry()).not.toThrow()
      expect(seen.at(-1)).toBe('incomplete')
      reveal.destroy()
    }
  })

  it('takes no notice of an error from another source', () => {
    const { reveal, state, fire, seen } = start()
    reveal.hold()
    fire('error', { sourceId: 'other' })
    state.loaded = true
    fire('render')
    expect(seen).toEqual(['loading', 'shown'])
  })

  it('holds a layer that is added later, and leaves it as it found it', () => {
    const { reveal, state, fire, opacity } = start()
    state.layers.clear()
    reveal.hold()
    state.layers.add('slope')
    fire('render')
    expect(opacity()).toBe(0)
    reveal.destroy()
    expect(opacity()).toBeUndefined()
  })

  it('takes its listeners and timer away', () => {
    const { reveal, listeners, opacity } = start()
    reveal.hold()
    reveal.destroy()
    // The watch on failed tiles stays with the map, which the next view reads.
    expect(listeners()).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
    expect(opacity()).toBeUndefined()
  })
})
