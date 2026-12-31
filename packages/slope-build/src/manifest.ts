import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeFileAtomic } from './atomic'
import { BASE_ZOOM, type Bbox, PYRAMID_ZOOM, TILE_SIZE } from './regions'

/** Bump when the archive layout or the meaning of a class changes. */
export const FORMAT_VERSION = 1

/** A file the build read: where it is, and the version the server gave it. `etag: null` is a 404. */
export interface SourceInfo {
  name: string
  url: string
  etag: string | null
  lastModified: string | null
}

export interface ManifestEntry {
  /** File name inside `UBAC_SLOPE_DIR`. */
  file: string
  sources: SourceInfo[]
  codeHash: string
  /** Boxes the archive was built for (every region that overlaps it). */
  boxes: Bbox[]
  baseZoom: number
  pyramidZoom: number
  /** ISO date. The only place a date is kept: the archive bytes carry none. */
  builtAt: string
  node: string
  bytes: number
  tiles: number
  tilesByZoom: Record<string, number>
  /** Share of z13 pixels per class index 0 to 4. */
  classShare: number[]
  /** Side neighbours that did not exist, so the edge pixel was repeated. */
  edgeRepeats: number
  /** z13 tiles that came from the overscaled planet fallback. */
  overscaledTiles: number
}

export interface Manifest {
  version: 1
  /** By archive name, `6-32-23`. */
  regions: Record<string, ManifestEntry>
}

const FILE = 'manifest.json'

export function readManifest(dir: string): Manifest {
  const path = join(dir, FILE)
  if (!existsSync(path)) return { version: 1, regions: {} }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    throw new Error(`Cannot read the manifest ${path}: ${(error as Error).message}`)
  }
  const m = parsed as Partial<Manifest> | null
  if (m?.version !== 1 || typeof m.regions !== 'object' || m.regions === null) {
    throw new Error(`The manifest ${path} has an unknown version (${String(m?.version)})`)
  }
  return m as Manifest
}

export function writeManifest(dir: string, manifest: Manifest): void {
  writeFileAtomic(join(dir, FILE), `${JSON.stringify(manifest, null, 2)}\n`)
}

/**
 * Hash of the code and constants that decide the output. Line endings are normalised so a
 * checkout on Windows gives the same hash as one on Linux.
 */
export function computeCodeHash(
  files: readonly string[],
  read: (file: string) => string,
  constants: Record<string, unknown>,
): string {
  const hash = createHash('sha256')
  for (const file of files) {
    hash.update(`${file}\0${read(file).replace(/\r\n/g, '\n')}\0`)
  }
  hash.update(JSON.stringify(constants))
  return hash.digest('hex')
}

/** The files whose bytes change the classes or the archive layout. */
export const CODE_FILES = [
  '../../map-engine/src/slope/classify.ts',
  '../../map-engine/src/slope/core.ts',
  '../../map-engine/src/slope/pad.ts',
  '../../map-engine/src/slope/slope.ts',
  '../../map-engine/src/slope/terrarium.ts',
  '../../map-engine/src/slope/dem-source.ts',
  '../../map-engine/src/slope/overscale.ts',
  './build.ts',
  './class-tile.ts',
  './dem-reader.ts',
  './image.ts',
  './pmtiles-writer.ts',
  './png.ts',
  './regions.ts',
  './reduce.ts',
]

export function currentCodeHash(): string {
  return computeCodeHash(
    CODE_FILES,
    (file) => readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8'),
    { format: FORMAT_VERSION, baseZoom: BASE_ZOOM, pyramidZoom: PYRAMID_ZOOM, tileSize: TILE_SIZE },
  )
}

export interface BuildDecision {
  build: boolean
  reason: string
}

export interface ShouldBuildInput {
  entry: ManifestEntry | undefined
  codeHash: string
  boxes: readonly Bbox[]
  baseZoom: number
  pyramidZoom: number
  outputExists: boolean
  force: boolean
  /** Asks the server for a source's current ETag (HEAD). */
  probe: (url: string) => Promise<{ found: boolean; etag: string | null }>
}

const sameBox = (a: Bbox, b: Bbox) =>
  a.west === b.west && a.south === b.south && a.east === b.east && a.north === b.north

/**
 * Whether a region needs a build. Cheap checks first; the sources are probed last, one HEAD
 * each. A different node version alone does not rebuild: it gives the same classes.
 */
export async function shouldBuild(input: ShouldBuildInput): Promise<BuildDecision> {
  const { entry } = input
  if (input.force) return { build: true, reason: 'forced' }
  if (!entry) return { build: true, reason: 'not built yet' }
  if (!input.outputExists) return { build: true, reason: 'output file missing' }
  if (entry.codeHash !== input.codeHash) {
    return { build: true, reason: 'code or thresholds changed' }
  }
  const sameBoxes =
    Array.isArray(entry.boxes) &&
    entry.boxes.length === input.boxes.length &&
    entry.boxes.every((box, i) => sameBox(box, input.boxes[i] as Bbox))
  if (!sameBoxes) return { build: true, reason: 'box changed' }
  if (entry.baseZoom !== input.baseZoom || entry.pyramidZoom !== input.pyramidZoom) {
    return { build: true, reason: 'zoom levels changed' }
  }
  for (const source of entry.sources) {
    const now = await input.probe(source.url)
    const etag = now.found ? now.etag : null
    if (etag !== source.etag) return { build: true, reason: `source ${source.name} changed` }
  }
  return { build: false, reason: 'unchanged' }
}
