import { RELIEF_TILES } from './relief/relief-loader'
import { RELIEF_MAX_ZOOM } from './slope/dem-source'
/**
 * Elevation data. Mapterhorn: open terrain tiles (Copernicus GLO-30 with national LiDAR
 * where available), Terrarium encoding, 512 px tiles, served as a static PMTiles archive.
 * https://mapterhorn.com. Attribution is required.
 */
export const MAPTERHORN_BASE = 'https://download.mapterhorn.com/'
export const MAPTERHORN_PLANET = `${MAPTERHORN_BASE}planet.pmtiles`

export const DEM_ATTRIBUTION = '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>'

export function demSource() {
  return {
    type: 'raster-dem' as const,
    // The planet up to z12, then the regional archives (`relief/relief-loader.ts`).
    tiles: [RELIEF_TILES],
    maxzoom: RELIEF_MAX_ZOOM,
    encoding: 'terrarium' as const,
    tileSize: 512,
    attribution: DEM_ATTRIBUTION,
  }
}
