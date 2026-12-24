import { DEFAULT_TERRAIN_FILTER } from '@ubac/map-engine'
import { describe, expect, it } from 'vitest'
import {
  loadCamera,
  loadContours,
  loadFilter,
  loadMapView,
  saveCamera,
  saveContours,
  saveFilter,
  saveMapView,
} from './viewState'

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

describe('view and filter at opening', () => {
  const stored = { 'ubac:view': 'filter', 'ubac:filter': 'slope=35-&aspect=N' }
  const kept = { sectors: ['N'], slopeMin: 35 }

  it('come from the device when the address says nothing', () => {
    expect(loadMapView(memoryStore(stored), '')).toBe('filter')
    expect(loadFilter(memoryStore(stored), '?utm=1')).toEqual(kept)
  })

  it('come from the address when it names them', () => {
    const search = '?view=filter&slope=25-40&elevation=2200-'
    expect(loadMapView(memoryStore({ 'ubac:view': 'slope' }), search)).toBe('filter')
    expect(loadFilter(memoryStore(stored), search)).toEqual({
      sectors: [],
      slopeMin: 25,
      slopeMax: 40,
      elevationMin: 2200,
    })
  })

  it('takes nothing stored for a part a filter link lacks', () => {
    expect(loadFilter(memoryStore(stored), '?view=filter')).toEqual(DEFAULT_TERRAIN_FILTER)
  })

  it('keeps the stored filter for a link to another view', () => {
    expect(loadMapView(memoryStore(stored), '?view=slope')).toBe('slope')
    expect(loadFilter(memoryStore(stored), '?view=slope')).toEqual(kept)
  })

  it('round-trips the filter', () => {
    const store = memoryStore()
    saveFilter({ sectors: ['N'], slopeMin: 35 }, store)
    expect(loadFilter(store, '')).toEqual(kept)
  })

  it.each(['nonsense', 'slope=35-&aspect=N,X', 'slope=31-45&aspect=N', '{"slopeMin":35}', ''])(
    'is the whole default for a stored %j',
    (bad) => {
      expect(loadFilter(memoryStore({ 'ubac:filter': bad }), '')).toBe(DEFAULT_TERRAIN_FILTER)
    },
  )

  it('is the default and does not throw when storage is blocked', () => {
    expect(loadFilter(throwing, '')).toBe(DEFAULT_TERRAIN_FILTER)
    expect(() => saveFilter(DEFAULT_TERRAIN_FILTER, throwing)).not.toThrow()
  })
})

describe('contour lines', () => {
  it('are off until they are switched on, and with a blocked store', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    }
    expect(loadContours(storage)).toBe(false)
    saveContours(true, storage)
    expect(loadContours(storage)).toBe(true)
    saveContours(false, storage)
    expect(loadContours(storage)).toBe(false)
    const blocked = () => {
      throw new Error('blocked')
    }
    expect(loadContours({ getItem: blocked })).toBe(false)
    expect(() => saveContours(true, { setItem: blocked })).not.toThrow()
  })
})

describe('saved camera', () => {
  const camera = { lng: 0.65, lat: 42.64, zoom: 12, pitch: 60, bearing: 10 }

  it('gives back the camera that was saved, as an address says it', () => {
    const store = memoryStore()
    saveCamera(camera, store)
    expect(loadCamera(store)).toBe('#12/42.64/0.65/10/60')
  })

  it('has nothing to give without a saved one', () => {
    expect(loadCamera(memoryStore())).toBeNull()
  })

  // A hash with bad numbers is turned down by the map: see find-your-way.spec.ts.
  it.each(['', 'nonsense', '{"lat":1}'])('ignores the bad value %j', (value) => {
    expect(loadCamera(memoryStore({ 'ubac:camera': value }))).toBeNull()
  })

  it('survives a blocked store', () => {
    expect(loadCamera(throwing)).toBeNull()
    expect(() => saveCamera(camera, throwing)).not.toThrow()
  })
})
