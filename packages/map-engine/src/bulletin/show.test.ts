import { describe, expect, it } from 'vitest'
import { hideBulletinLayers, showBulletinLayers } from './show'

function fakeMap() {
  const layers = new Map<string, { layout: Record<string, unknown>; filter?: unknown }>()
  let added = 0
  return {
    layers,
    added: () => added,
    getLayer: (id: string) => layers.get(id),
    getLayersOrder: () => ['slope', 'names', ...layers.keys()],
    addLayer: (layer: { id: string; layout?: Record<string, unknown>; filter?: unknown }) => {
      added++
      layers.set(layer.id, { layout: { ...layer.layout }, filter: layer.filter })
    },
    setFilter: (id: string, filter: unknown) => {
      const layer = layers.get(id)
      if (layer) layer.filter = filter
    },
    setLayoutProperty: (id: string, name: string, value: unknown) => {
      const layer = layers.get(id)
      if (layer) layer.layout[name] = value
    },
    setPaintProperty: () => {},
  }
}

const day = { day: '2026-12-22', levels: new Map([['AD-01', 3 as const]]), loading: false }
const visibility = (map: ReturnType<typeof fakeMap>) =>
  [...map.layers.values()].map((l) => l.layout.visibility ?? 'visible')

describe('bulletin layers', () => {
  it('are added once, then hidden and shown again', () => {
    const map = fakeMap()
    showBulletinLayers(map, day, 'slope')
    const count = map.added()
    expect(count).toBeGreaterThan(0)
    hideBulletinLayers(map)
    expect(new Set(visibility(map))).toEqual(new Set(['none']))
    showBulletinLayers(map, day, 'slope')
    expect(map.added()).toBe(count)
    expect(new Set(visibility(map))).toEqual(new Set(['visible']))
  })

  it('takes a new day and keeps the ratings hidden while they load', () => {
    const map = fakeMap()
    showBulletinLayers(map, day, 'slope')
    const before = JSON.stringify(map.layers.get('ubac-bulletin-fill')?.filter)
    showBulletinLayers(map, { day: '2026-12-23', levels: new Map(), loading: true }, 'slope')
    expect(JSON.stringify(map.layers.get('ubac-bulletin-fill')?.filter)).not.toBe(before)
    expect(map.layers.get('ubac-bulletin-none')?.layout.visibility).toBe('none')
    expect(map.layers.get('ubac-bulletin-line')?.layout.visibility).toBe('visible')
  })

  it('changes the day without MapLibre checking the expressions again', () => {
    const map = fakeMap()
    const options: unknown[] = []
    const set = (_: string, __: unknown, ___?: unknown, last?: unknown) => options.push(last ?? ___)
    showBulletinLayers(map, day, 'slope')
    const spied = {
      ...map,
      setFilter: (id: string, filter: unknown, given?: unknown) => set(id, filter, given),
      setPaintProperty: (id: string, name: string, value: unknown, given?: unknown) =>
        set(id, name, value, given),
    }
    showBulletinLayers(spied, { ...day, day: '2026-12-23' }, 'slope')
    expect(options.length).toBeGreaterThan(0)
    for (const given of options) expect(given).toEqual({ validate: false })
  })

  it('has nothing to hide before the view was picked', () => {
    const map = fakeMap()
    hideBulletinLayers(map)
    expect(map.added()).toBe(0)
  })
})
