/**
 * The bulletin layers on the map. They are added the first time the view is picked and then only
 * hidden, which costs less than adding them again each time.
 */
import type { LayerSpecification } from 'maplibre-gl'
import { type BulletinLayerState, bulletinLayers } from './layers'

export interface BulletinMap {
  getLayer: (id: string) => unknown
  getLayersOrder: () => string[]
  addLayer: (layer: LayerSpecification, before?: string) => unknown
  setFilter: (layer: string, filter: never) => unknown
  setLayoutProperty: (layer: string, name: string, value: unknown) => unknown
  setPaintProperty: (layer: string, name: string, value: unknown) => unknown
}

/** The ids, whatever the day. */
const IDS = bulletinLayers({ day: '', levels: new Map(), loading: false }).map((l) => l.id)

/** Adds the layers above `below`, or brings the ones there to this day. */
export function showBulletinLayers(map: BulletinMap, state: BulletinLayerState, below: string) {
  const order = map.getLayersOrder()
  const before = order[order.indexOf(below) + 1]
  for (const layer of bulletinLayers(state)) {
    if (!map.getLayer(layer.id)) {
      map.addLayer(layer, before)
      continue
    }
    // MapLibre leaves alone what does not change. Opacities are not touched: a reveal owns them.
    const { filter, layout, paint } = layer as {
      filter?: unknown
      layout?: Record<string, unknown>
      paint?: Record<string, unknown>
    }
    map.setFilter(layer.id, filter as never)
    map.setLayoutProperty(layer.id, 'visibility', layout?.visibility ?? 'visible')
    if (layout?.['text-field']) map.setLayoutProperty(layer.id, 'text-field', layout['text-field'])
    if (paint?.['fill-color']) map.setPaintProperty(layer.id, 'fill-color', paint['fill-color'])
  }
}

export function hideBulletinLayers(map: Pick<BulletinMap, 'getLayer' | 'setLayoutProperty'>) {
  for (const id of IDS) {
    if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none')
  }
}
