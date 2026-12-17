/**
 * Elevation data. Mapterhorn: open terrain tiles (Copernicus GLO-30 with national LiDAR
 * where available), Terrarium encoding, 512 px tiles, served as a static PMTiles archive.
 * https://mapterhorn.com. Attribution is required.
 */
export const MAPTERHORN_PLANET = 'https://download.mapterhorn.com/planet.pmtiles'

/** Highest zoom in the planet archive header. Layers built on it overzoom above this. */
export const DEM_MAX_ZOOM = 12

export const DEM_ATTRIBUTION = '<a href="https://mapterhorn.com/attribution">© Mapterhorn</a>'

export interface DemSourceOptions {
  /** PMTiles archive URL. Defaults to the Mapterhorn planet archive. */
  url?: string
}

export function demSource(options: DemSourceOptions = {}) {
  return {
    type: 'raster-dem' as const,
    url: `pmtiles://${options.url ?? MAPTERHORN_PLANET}`,
    encoding: 'terrarium' as const,
    tileSize: 512,
    attribution: DEM_ATTRIBUTION,
  }
}
