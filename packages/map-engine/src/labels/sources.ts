import type { VectorSourceSpecification } from 'maplibre-gl'

export const BASEMAP_SOURCE = 'ubac-basemap'

/** Regions with a `ubac-muntanya-<region>.pmtiles` archive (`pnpm basemap:muntanya --region`). */
export const MUNTANYA_REGIONS = ['pyrenees', 'alps'] as const
export type MuntanyaRegion = (typeof MUNTANYA_REGIONS)[number]

/** One source per region, so a missing archive only takes its own region's names away (FR-011). */
export const MUNTANYA_SOURCES: Record<MuntanyaRegion, string> = {
  pyrenees: 'ubac-muntanya-pyrenees',
  alps: 'ubac-muntanya-alps',
}

/**
 * The id of the style layer for one class of the other mountain names, lifts and pistes in one
 * region: `mountain-glacier-alps`. The class is a key of `MOUNTAIN_MIN_ZOOM`.
 */
export function mountainLayerId(cls: string, region: MuntanyaRegion): string {
  return `mountain-${cls}-${region}`
}

/** Where the dev and preview servers serve the label archives (`vite-plugin-slope-data.ts`). */
export const DEFAULT_BASEMAP_BASE_URL = '/basemap-data/'

const BASEMAP_ARCHIVE = 'basemap.pmtiles'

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

/** Where the basemap archive is, for a reader of its own tiles (`paths/finder.ts`). */
export const basemapArchiveUrl = (baseUrl?: string): string =>
  archiveUrl(baseUrl, BASEMAP_ARCHIVE).replace('pmtiles://', '')

/** Roads, water and places of the Protomaps extract (`pnpm basemap:extract`). */
export function basemapSource(baseUrl?: string): VectorSourceSpecification {
  return {
    type: 'vector',
    url: archiveUrl(baseUrl, BASEMAP_ARCHIVE),
    attribution: BASEMAP_ATTRIBUTION,
  }
}

/** Peaks, passes, huts and the other mountain names of one region (`pnpm basemap:muntanya`). */
export function muntanyaSource(
  region: MuntanyaRegion,
  baseUrl?: string,
): VectorSourceSpecification {
  return {
    type: 'vector',
    url: archiveUrl(baseUrl, `ubac-muntanya-${region}.pmtiles`),
    attribution: MUNTANYA_ATTRIBUTION,
  }
}

export function labelSources(baseUrl?: string): Record<string, VectorSourceSpecification> {
  return {
    [BASEMAP_SOURCE]: basemapSource(baseUrl),
    ...Object.fromEntries(
      MUNTANYA_REGIONS.map((region) => [MUNTANYA_SOURCES[region], muntanyaSource(region, baseUrl)]),
    ),
  }
}
