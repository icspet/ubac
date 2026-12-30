/**
 * Whether a point is on a glacier, read from the mountain archives themselves, so that the answer
 * does not depend on the zoom or the view of the map.
 */
import { openArchive as openPMTiles } from '../archive'
import { MUNTANYA_REGIONS, type MuntanyaRegion, muntanyaSource } from '../labels/sources'
import { readLayers } from '../mvt-read'
import type { Archive as Tiles } from '../paths/finder'
import { isNotFound } from '../slope/not-found'
import { lngLatToTilePixel, TILE_SIZE } from '../slope/point'
import { GLACIER_SOURCE_LAYER } from './layer'

type Archive = Tiles & { getHeader: () => Promise<unknown> }

/** The finest zoom of the mountain archives. */
const ZOOM = 14

/** Even-odd over every ring, so that a hole (a nunatak) is not the glacier. */
function inRings(rings: [number, number][][], x: number, y: number): boolean {
  let inside = false
  for (const ring of rings) {
    for (const [i, [ax, ay]] of ring.entries()) {
      const [bx, by] = ring[(i + 1) % ring.length] as [number, number]
      if (ay > y !== by > y && x < ax + ((y - ay) * (bx - ax)) / (by - ay)) inside = !inside
    }
  }
  return inside
}

export function glacierReader({
  baseUrl,
  openArchive = openPMTiles,
}: {
  /** The folder of the archives, as the map's style has it. */
  baseUrl?: string | undefined
  openArchive?: (url: string) => Archive
} = {}) {
  const archives = new Map<MuntanyaRegion, Archive>()

  return async (
    { lng, lat }: { lng: number; lat: number },
    signal?: AbortSignal,
  ): Promise<boolean> => {
    const at = lngLatToTilePixel(lng, lat, ZOOM)
    if (!at) return false
    const { x, y } = at.tile

    const inRegion = async (region: MuntanyaRegion) => {
      const url = muntanyaSource(region, baseUrl).url?.replace('pmtiles://', '') as string
      const archive = archives.get(region) ?? openArchive(url)
      archives.set(region, archive)
      try {
        try {
          await archive.getHeader()
        } catch (error) {
          // A region whose archive is not there has no data, like the names on the map (FR-011).
          // Only its header says so: a tile that answers 404 is a failure, not ground without ice.
          if (isNotFound(error)) return false
          throw error
        }
        const tile = await archive.getZxy(ZOOM, x, y, signal)
        if (!tile) return false
        const layer = readLayers(new Uint8Array(tile.data)).find(
          (l) => l.name === GLACIER_SOURCE_LAYER,
        )
        if (!layer) return false
        const scale = layer.extent / TILE_SIZE
        return layer.features.some((feature) =>
          inRings(feature.geometry(), at.px * scale, at.py * scale),
        )
      } catch (error) {
        const cause = error instanceof Error ? error.message : String(error)
        throw new Error(`Cannot read the glacier tile ${ZOOM}/${x}/${y} of ${url}: ${cause}`)
      }
    }
    const reads = await Promise.allSettled(MUNTANYA_REGIONS.map(inRegion))
    if (reads.some((r) => r.status === 'fulfilled' && r.value)) return true
    const failed = reads.find((r) => r.status === 'rejected')
    if (failed) throw failed.reason
    return false
  }
}
