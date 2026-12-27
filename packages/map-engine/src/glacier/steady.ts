import { MOUNTAIN_MIN_ZOOM } from '../labels/zoom-bands'

/** Zoom levels a picture may be behind the map: a dash is then 6 % larger or smaller. */
const BEHIND = 1 / 12

/** What is read of MapLibre that it does not type. `steady.test.ts` and the e2e test hold it to it. */
interface GroundTile {
  rttObjects: ({ fingerprint?: { _zoom?: number } } | undefined)[]
  releaseRTT: (painter: unknown) => void
}
export interface SteadyMap {
  getZoom: () => number
  on: (type: 'zoom', listener: () => void) => unknown
  off: (type: 'zoom', listener: () => void) => unknown
  painter: unknown
  terrain?: { tileManager: { getRenderableTiles: () => GroundTile[] } } | null
}

/**
 * Keeps the dashes on the ice at one size on screen while the map zooms. MapLibre drapes a picture
 * of the layers over each tile of the 3D terrain and stretches it until the zoom ends. Here the
 * one most out of date is dropped at each step of the zoom, and MapLibre draws it again in that
 * frame: one tile a frame, as it does by itself after a zoom. Returns its stop.
 */
export function steadyGlaciers(map: SteadyMap): () => void {
  const onZoom = () => {
    if (!map.terrain) return
    const zoom = map.getZoom()
    // Farther out there is no hatch, and it would go tile by tile.
    if (zoom < MOUNTAIN_MIN_ZOOM.glacier) return
    let worst: GroundTile | undefined
    let most = BEHIND
    for (const tile of map.terrain.tileManager.getRenderableTiles()) {
      const drawn = tile.rttObjects.find((picture) => picture)?.fingerprint?._zoom
      const behind = drawn === undefined ? 0 : Math.abs(zoom - drawn)
      if (behind > most) [worst, most] = [tile, behind]
    }
    worst?.releaseRTT(map.painter)
  }
  map.on('zoom', onZoom)
  return () => map.off('zoom', onZoom)
}
