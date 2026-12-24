import { HILLSHADE_SOURCE, SHARP_SOURCE } from '../style'

export interface EdgesMap {
  getSource: (id: string) => unknown
  setFeatureState: (feature: { source: string; id: number }, state: object) => unknown
  on: (type: string, listener: (event: object) => void) => unknown
  off: (type: string, listener: (event: object) => void) => unknown
}

/**
 * Draws the shading again once the map is still, if tiles of it came since the last time. A tile's
 * edge needs its neighbour: when that one comes later MapLibre corrects the edge, but keeps the
 * picture already draped over the 3D terrain, with a dark line along the border. Setting a feature
 * state, even the same one, makes it drop that picture; the shading has no features and reads none.
 * Returns its stop.
 */
export function redrawTileEdges(map: EdgesMap): () => void {
  const changed = new Set<string>()
  const onData = (event: object) => {
    const { sourceId, tile } = event as { sourceId?: string; tile?: unknown }
    if (tile && (sourceId === HILLSHADE_SOURCE || sourceId === SHARP_SOURCE)) changed.add(sourceId)
  }
  const onIdle = () => {
    for (const source of changed) {
      if (map.getSource(source)) map.setFeatureState({ source, id: 0 }, { redrawn: true })
    }
    changed.clear()
  }
  map.on('sourcedata', onData)
  map.on('idle', onIdle)
  return () => {
    map.off('sourcedata', onData)
    map.off('idle', onIdle)
  }
}
