import type { Map as MapLibreMap } from 'maplibre-gl'
import { describe, expect, it, vi } from 'vitest'
import { glacierLayerIds } from '../glacier/layer'
import { WINTER_SOURCE } from '../winter/source'

const protocol = vi.hoisted(() => ({ addProtocol: vi.fn(), removeProtocol: vi.fn() }))
vi.mock('maplibre-gl', () => protocol)
vi.mock('../protocols', () => ({ reliefImage: vi.fn(), slopeClassSource: () => ({}) }))

const { createWinterLayer } = await import('./winter-layer')

/** A map with only the order of its layers. */
function fakeMap(layers: string[]) {
  const order = [...layers]
  const sources = new Set<string>()
  const put = (id: string, before?: string) =>
    order.splice(before === undefined ? order.length : order.indexOf(before), 0, id)
  const drop = (id: string) => order.splice(order.indexOf(id), 1)
  const map = {
    style: {},
    on: vi.fn(),
    once: vi.fn(),
    off: vi.fn(),
    getLayer: (id: string) => (order.includes(id) ? {} : undefined),
    getLayersOrder: () => [...order],
    addSource: (id: string) => sources.add(id),
    getSource: (id: string) => (sources.has(id) ? {} : undefined),
    removeSource: (id: string) => sources.delete(id),
    addLayer: ({ id }: { id: string }, before?: string) => put(id, before),
    removeLayer: drop,
    moveLayer: (id: string, before?: string) => {
      drop(id)
      put(id, before)
    },
  }
  return { map: map as unknown as MapLibreMap, order, sources }
}

describe('the winter layer', () => {
  const glacier = glacierLayerIds()
  const style = ['hillshade', ...glacier, 'slope', 'basemap-water', 'basemap-rivers', 'names']

  it('lies under the glacier hatch and under the water, and leaves the map as it was', () => {
    const { map, order, sources } = fakeMap(style)
    const layer = createWinterLayer(map)
    expect(order).toEqual([
      'hillshade',
      WINTER_SOURCE,
      ...glacier,
      'slope',
      // Over the drawing, so that lakes and the coast do not read as snow.
      'basemap-water',
      'basemap-rivers',
      'names',
    ])
    layer.destroy()
    expect(order).toEqual(style)
    expect(sources.size).toBe(0)
    expect(protocol.removeProtocol).toHaveBeenCalledWith(WINTER_SOURCE)
  })
})
