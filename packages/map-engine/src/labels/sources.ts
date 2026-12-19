import type { VectorSourceSpecification } from 'maplibre-gl'

export const BASEMAP_SOURCE = 'ubac-basemap'
export const MUNTANYA_SOURCE = 'ubac-muntanya'

/** Where the dev and preview servers serve the label archives (`vite-plugin-slope-data.ts`). */
export const DEFAULT_BASEMAP_BASE_URL = '/basemap-data/'

const BASEMAP_ARCHIVE = 'basemap.pmtiles'
const MUNTANYA_ARCHIVE = 'ubac-muntanya.pmtiles'

const OSM_CREDIT =
  '<a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a>'

/** OpenStreetMap data under the ODbL: the credit and the licence link are required (FR-010). */
export const MUNTANYA_ATTRIBUTION = OSM_CREDIT

/**
 * The basemap is the Protomaps build of OpenStreetMap data. It repeats the credit of the other
 * archive on purpose: MapLibre drops an attribution that is part of another, so the page shows
 * "© OpenStreetMap contributors" once.
 */
export const BASEMAP_ATTRIBUTION = `${OSM_CREDIT}, <a href="https://protomaps.com" target="_blank">Protomaps</a>`

function archiveUrl(baseUrl: string | undefined, archive: string): string {
  const base = (baseUrl || DEFAULT_BASEMAP_BASE_URL).replace(/\/+$/, '')
  return `pmtiles://${base}/${archive}`
}

/** Roads, water and places of the Protomaps extract (`pnpm basemap:extract`). */
export function basemapSource(baseUrl?: string): VectorSourceSpecification {
  return {
    type: 'vector',
    url: archiveUrl(baseUrl, BASEMAP_ARCHIVE),
    attribution: BASEMAP_ATTRIBUTION,
  }
}

/** Peaks, passes, huts and the other mountain names (`pnpm basemap:muntanya`). */
export function muntanyaSource(baseUrl?: string): VectorSourceSpecification {
  return {
    type: 'vector',
    url: archiveUrl(baseUrl, MUNTANYA_ARCHIVE),
    attribution: MUNTANYA_ATTRIBUTION,
  }
}

export function labelSources(baseUrl?: string): Record<string, VectorSourceSpecification> {
  return {
    [BASEMAP_SOURCE]: basemapSource(baseUrl),
    [MUNTANYA_SOURCE]: muntanyaSource(baseUrl),
  }
}
