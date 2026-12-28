import type { Map as MapLibreMap } from 'maplibre-gl'
import { describe, expect, it, vi } from 'vitest'
import { glacierLayerIds } from '../glacier/layer'
import { WINTER_SOURCE } from '../winter/source'

const protocol = vi.hoisted(() => {
  let limit = 16
  return {
    addProtocol: vi.fn(),
    removeProtocol: vi.fn(),
    getMaxParallelImageRequests: () => limit,
    setMaxParallelImageRequests: (next: number) => {
      limit = next
    },
  }
})
const loads = vi.hoisted(() => [] as ((picture: ArrayBuffer) => void)[])
vi.mock('../winter/load', () => ({
  createWinterLoader: () => () => new Promise<ArrayBuffer>((resolve) => loads.push(resolve)),
}))
vi.mock('maplibre-gl', () => protocol)
const classes = vi.hoisted(() => ({ hasClassTile: vi.fn(), getClassTile: vi.fn() }))
vi.mock('../protocols', () => ({ reliefImage: vi.fn(), slopeClassSource: () => classes }))
const forest = vi.hoisted(() => ({ has: vi.fn(), read: vi.fn() }))
vi.mock('../winter/forest-source', () => ({ createForestSource: () => forest }))

const { createWinterLayer, winterCoverage } = await import('./winter-layer')

/** A map with only the order of its layers. */
function fakeMap(layers: string[]) {
  const order = [...layers]
  const sources = new Map<string, unknown>()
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
    addSource: (id: string, source: unknown) => sources.set(id, source),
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

  it('credits ESA WorldCover while it is on the map', () => {
    const { map, sources } = fakeMap(style)
    createWinterLayer(map)
    expect(sources.get(WINTER_SOURCE)).toMatchObject({
      attribution:
        'Adapted from © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>',
    })
  })

  it('does not count its waiting tiles against what MapLibre reads at a time', async () => {
    const layer = createWinterLayer(fakeMap(style).map)
    const answer = protocol.addProtocol.mock.lastCall?.[1]
    const limit = protocol.getMaxParallelImageRequests
    // Each tile that waits for its turn would hold one of the places of the 3D relief.
    const tiles = [1, 2].map((x) =>
      answer({ url: `${WINTER_SOURCE}://14/${x}/1` }, new AbortController()),
    )
    expect(limit()).toBe(18)
    for (const done of loads.splice(0)) done(new ArrayBuffer(1))
    await Promise.all(tiles)
    expect(limit()).toBe(16)
    layer.destroy()
  })
})

describe('where the winter map is drawn', () => {
  // [lng, lat]
  const at = (lng: number): [number, number][] => [[lng, 42.6]]

  it.each([
    ['data', true, 'covered'],
    ['data', false, 'outside'],
    ['no-data', true, 'outside'],
  ] as const)('needs the slope classes (%s) and the forest (%s)', async (slope, wood, said) => {
    classes.hasClassTile.mockResolvedValue(slope)
    forest.has.mockResolvedValue(wood)
    // Another place each time: what is found of a tile is kept.
    expect(await winterCoverage(at(wood ? (slope === 'data' ? 0.1 : 1.1) : 2.1))).toBe(said)
  })
})
