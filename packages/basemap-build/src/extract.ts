import { type Bbox, REGIONS, type RegionName } from './regions'
import { BASEMAP_LAYERS } from './strip'

/**
 * The Protomaps daily build the extract reads, pinned so two runs give the same archive. Builds
 * are kept for a limited time: pass `--build` for a newer one and record why.
 */
export const PROTOMAPS_BUILD = '20261218'

/** Highest zoom of the extract. MapLibre overzooms above it. */
export const EXTRACT_MAXZOOM = 14

const BUILD_NAME = /^\d{8}$/

function checkBuild(build: string): void {
  if (!BUILD_NAME.test(build)) {
    throw new Error(`Protomaps build "${build}" is not a daily build name (YYYYMMDD)`)
  }
}

export function buildUrl(build: string): string {
  checkBuild(build)
  return `https://build.protomaps.com/${build}.pmtiles`
}

export function buildDate(build: string): string {
  checkBuild(build)
  return `${build.slice(0, 4)}-${build.slice(4, 6)}-${build.slice(6)}`
}

export interface MultiPolygon {
  type: 'MultiPolygon'
  coordinates: number[][][][]
}

const ring = ({ west, south, east, north }: Bbox) => [
  [west, south],
  [east, south],
  [east, north],
  [west, north],
  [west, south],
]

/** One polygon per region box, counter-clockwise, for `pmtiles extract --region`. */
export function regionPolygon(regions: readonly RegionName[]): MultiPolygon {
  if (regions.length === 0) throw new Error('Give at least one region to extract')
  return { type: 'MultiPolygon', coordinates: regions.map((r) => [ring(REGIONS[r].bbox)]) }
}

export interface ExtractOptions {
  source: string
  output: string
  regionPath: string
}

/** Arguments of the `pmtiles` CLI. */
export function extractArgs(options: ExtractOptions): string[] {
  return [
    'extract',
    options.source,
    options.output,
    `--region=${options.regionPath}`,
    `--maxzoom=${EXTRACT_MAXZOOM}`,
  ]
}

export interface ManifestInput {
  build: string
  regions: readonly RegionName[]
  file: string
  bytes: number
  sha256: string
  builtAt: string
  tools: { pmtiles: string; node: string }
}

export function extractManifest(input: ManifestInput) {
  return {
    version: 1 as const,
    file: input.file,
    bytes: input.bytes,
    sha256: input.sha256,
    builtAt: input.builtAt,
    source: {
      name: 'Protomaps daily build',
      build: input.build,
      buildDate: buildDate(input.build),
      url: buildUrl(input.build),
    },
    regions: [...input.regions],
    layers: [...BASEMAP_LAYERS],
    maxzoom: EXTRACT_MAXZOOM,
    tools: input.tools,
  }
}
