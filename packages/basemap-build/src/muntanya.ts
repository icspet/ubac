import type { Bbox, RegionName } from './regions.ts'

/** Planetiler release the schema was written against. 0.11 needs Java 25 or later. */
export const PLANETILER_VERSION = '0.11.0'

/**
 * Geofabrik extracts to read for each region. The Pyrenees have no extract of their own, so the
 * three countries are read and `--bounds` keeps the region. T004 measured this route.
 */
export const PBF_ROUTES: Record<RegionName, readonly string[]> = {
  pyrenees: ['spain', 'france', 'andorra'],
  alps: ['alps'],
}

/** A path as YAML and Planetiler read it on every system: slashes only. */
const slashes = (path: string) => path.replaceAll('\\', '/')

/** The `sources:` block: one OSM source per extract, downloaded from Geofabrik if missing. */
export function sourcesYaml(names: readonly string[], sourcesDir: string): string {
  const dir = slashes(sourcesDir).replace(/\/$/, '')
  const lines = ['sources:']
  for (const name of names) {
    lines.push(
      `  osm_${name}:`,
      '    type: osm',
      `    url: ${JSON.stringify(`geofabrik:${name}`)}`,
      `    local_path: ${JSON.stringify(`${dir}/${name}.osm.pbf`)}`,
    )
  }
  return `${lines.join('\n')}\n\n`
}

/** The schema Planetiler reads: the sources, then `ubac-muntanya.yml` untouched. */
export function schemaText(names: readonly string[], sourcesDir: string, schema: string): string {
  return sourcesYaml(names, sourcesDir) + schema
}

export interface PlanetilerOptions {
  schemaPath: string
  output: string
  bbox: Bbox
  tmpDir: string
  layerStats?: boolean
}

/** Arguments after `-jar planetiler.jar`. */
export function planetilerArgs(options: PlanetilerOptions): string[] {
  const { west, south, east, north } = options.bbox
  return [
    'generate-custom',
    `--schema=${slashes(options.schemaPath)}`,
    `--output=${slashes(options.output)}`,
    `--bounds=${west},${south},${east},${north}`,
    '--maxzoom=14',
    `--tmpdir=${slashes(options.tmpDir)}`,
    '--force',
    ...(options.layerStats ? ['--output_layerstats=true'] : []),
  ]
}
