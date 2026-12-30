export interface ContextMap {
  getTerrain: () => object | null
  setTerrain: (terrain: object | null) => unknown
  on: (type: string, listener: () => void) => unknown
  off: (type: string, listener: () => void) => unknown
}

/**
 * Tells when the browser takes the map's WebGL context away, and when the map is whole again.
 * MapLibre rebuilds the style by itself, but drapes it over the 3D relief with pictures of the lost
 * context: the ground goes black, or yellow like a steep slope (constitution I). Taking the relief
 * off and on again before the first frame makes new ones. Between the two calls the map has no
 * style, and most of its methods throw. Returns its stop.
 */
export function watchContext(
  map: ContextMap,
  { onLost, onBack }: { onLost: () => void; onBack: () => void },
): () => void {
  const rebuilt = () => {
    map.off('style.load', rebuilt)
    const terrain = map.getTerrain()
    if (terrain) {
      map.setTerrain(null)
      map.setTerrain(terrain)
    }
    onBack()
  }
  const lost = () => {
    map.off('style.load', rebuilt)
    onLost()
  }
  const restored = () => map.on('style.load', rebuilt)
  map.on('webglcontextlost', lost)
  map.on('webglcontextrestored', restored)
  return () => {
    map.off('webglcontextlost', lost)
    map.off('webglcontextrestored', restored)
    map.off('style.load', rebuilt)
  }
}
