import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { regionalArchiveUrl } from '@ubac/map-engine/dem-source'
import type { DecodedImage } from '@ubac/map-engine/slope'
import { oversizeWarnings } from './archive-size'
import { writeFileAtomic } from './atomic'
import { buildTiles } from './build'
import { cacheDirOf, createDemReader } from './dem-reader'
import type { Http } from './http'
import { acquireLock } from './lock'
import {
  currentCodeHash,
  FORMAT_VERSION,
  type ManifestEntry,
  readManifest,
  shouldBuild,
  writeManifest,
} from './manifest'
import { writePmtiles } from './pmtiles-writer'
import {
  type Archive,
  archivesOf,
  BASE_ZOOM,
  type Bbox,
  boxesOfArchive,
  outputFile,
  PYRAMID_ZOOM,
  REGION_ZOOM,
  REGIONS,
  TILE_SIZE,
  tileBbox,
} from './regions'

export const ATTRIBUTION_URL = 'https://download.mapterhorn.com/attribution.json'

export interface RunOptions {
  /** `UBAC_SLOPE_DIR`: the archives, `manifest.json` and `cache/` live here. */
  dir: string
  /** A key of `regions`: `pyrenees` or `alps`. */
  region: string
  regions?: Record<string, { bbox: Bbox }>
  /** Build only this z6 archive of the region, such as `6-33-22`. */
  only?: string
  /** Zoom whose tile grid the boxes snap to. Default Zp; tests with tiny boxes pass 13. */
  snapZoom?: number
  force?: boolean
  http: Http
  decode?: (bytes: ArrayBuffer) => Promise<DecodedImage>
  tileSize?: number
  log?: (line: string) => void
  now?: () => Date
  /** Size above which an archive is warned about. Default SC-010's; tests pass a small one. */
  maxArchiveBytes?: number
}

export interface ArchiveReport {
  name: string
  file: string
  bytes: number
  tiles: number
  tilesByZoom: Record<string, number>
  classShare: number[]
  edgeRepeats: number
  overscaledTiles: number
  /** HTTP requests of this archive, retries included, and the body bytes they brought. */
  requests: number
  downloadedBytes: number
  seconds: number
}

export interface RunReport {
  built: ArchiveReport[]
  skipped: Array<{ name: string; reason: string }>
  /** Archives of the run, built or skipped, that are over the size limit. */
  warnings: string[]
}

/**
 * Header bounds of the archive: the one box around the built z8 tiles. With two regions in one
 * archive it also covers the gap between them, so it is not a coverage mask. The client reads
 * coverage from tile absence (T031); the exact boxes are in the metadata under `boxes`.
 */
function boundsOf(archive: Archive, boxes: readonly Bbox[]): Bbox {
  const t = tileBbox(REGION_ZOOM, archive.x, archive.y)
  const clipped = boxes
    .map((b) => ({
      west: Math.max(t.west, b.west),
      south: Math.max(t.south, b.south),
      east: Math.min(t.east, b.east),
      north: Math.min(t.north, b.north),
    }))
    .filter((b) => b.west < b.east && b.south < b.north)
  return {
    west: Math.min(...clipped.map((b) => b.west)),
    south: Math.min(...clipped.map((b) => b.south)),
    east: Math.max(...clipped.map((b) => b.east)),
    north: Math.max(...clipped.map((b) => b.north)),
  }
}
/** Builds each z6 archive of a region, one at a time, skipping the ones that are up to date. */
export async function runBuild(options: RunOptions): Promise<RunReport> {
  const table: Record<string, { bbox: Bbox }> = options.regions ?? REGIONS
  const def = table[options.region]
  if (!def) throw new Error(`Unknown region ${options.region}`)
  let archives = archivesOf(def.bbox)
  if (options.only) {
    archives = archives.filter((a) => a.name === options.only)
    if (archives.length === 0) {
      throw new Error(`Archive ${options.only} is not part of the region ${options.region}`)
    }
  }
  mkdirSync(options.dir, { recursive: true })
  const release = acquireLock(options.dir)
  try {
    return await runLocked(options, archives)
  } finally {
    release()
  }
}

async function runLocked(options: RunOptions, archives: Archive[]): Promise<RunReport> {
  const { dir, http } = options
  const log = options.log ?? (() => {})
  const table: Record<string, { bbox: Bbox }> = options.regions ?? REGIONS
  const codeHash = currentCodeHash()
  const report: RunReport = { built: [], skipped: [], warnings: [] }

  for (const archive of archives) {
    const file = outputFile(archive)
    const path = join(dir, file)
    // Temp files a killed run left behind (`<file>.<pid>.<random>.tmp`, or the old `<file>.tmp`).
    for (const leftover of readdirSync(dir))
      if (leftover.startsWith(`${file}.`) && leftover.endsWith('.tmp'))
        rmSync(join(dir, leftover), { force: true })
    const entry = readManifest(dir).regions[archive.name]
    const boxes = boxesOfArchive(archive, table, options.snapZoom)
    const decision = await shouldBuild({
      entry,
      codeHash,
      boxes,
      baseZoom: BASE_ZOOM,
      pyramidZoom: PYRAMID_ZOOM,
      outputExists: existsSync(path),
      force: options.force ?? false,
      probe: (url) => http.head(url),
    })
    if (!decision.build) {
      log(`${archive.name}: skipped, ${decision.reason}`)
      report.skipped.push({ name: archive.name, reason: decision.reason })
      continue
    }
    log(`${archive.name}: building (${decision.reason})`)
    const own = await http.head(regionalArchiveUrl(archive.x, archive.y))
    if (!own.found) {
      throw new Error(
        `${archive.name}: Mapterhorn has no archive ${regionalArchiveUrl(archive.x, archive.y)} (404). Not building this region from the planet archive alone.`,
      )
    }

    const started = performance.now()
    const requests = http.stats.requests
    const bytesBefore = http.stats.bytes
    const reader = createDemReader({
      cacheDir: cacheDirOf(dir),
      http,
      ...(options.decode ? { decode: options.decode } : {}),
    })
    const size = options.tileSize ?? TILE_SIZE
    const { tiles, stats } = await buildTiles({
      boxes,
      archive,
      reader,
      tileSize: size,
      log,
    })
    if (tiles.length === 0) throw new Error(`${archive.name} has no tile inside the box`)

    const attribution = await http.get(ATTRIBUTION_URL)
    const sources = reader.sources()
    const bytes = writePmtiles(tiles, {
      bounds: boundsOf(archive, boxes),
      metadata: {
        name: `Ubac slope classes ${archive.name}`,
        description:
          'Slope class per pixel: 0 under 30 degrees, 1 to 4 for 30, 35, 40 and 45 degrees and more. Not avalanche danger.',
        attribution:
          'Elevation: Mapterhorn (https://mapterhorn.com/attribution) and the sources listed under "sources".',
        format: FORMAT_VERSION,
        baseZoom: BASE_ZOOM,
        pyramidZoom: PYRAMID_ZOOM,
        codeHash,
        boxes,
        inputs: sources,
        sources: JSON.parse(new TextDecoder().decode(attribution.data)) as unknown,
      },
    })
    writeFileAtomic(path, bytes)

    const total = stats.classCounts.reduce((a, b) => a + b, 0)
    const next: ManifestEntry = {
      file,
      sources,
      codeHash,
      boxes: [...boxes],
      baseZoom: BASE_ZOOM,
      pyramidZoom: PYRAMID_ZOOM,
      builtAt: (options.now?.() ?? new Date()).toISOString(),
      node: process.version,
      bytes: bytes.length,
      tiles: tiles.length,
      tilesByZoom: Object.fromEntries(Object.entries(stats.tilesByZoom).map(([z, n]) => [z, n])),
      classShare: stats.classCounts.map((n) => (total === 0 ? 0 : n / total)),
      edgeRepeats: stats.edgeRepeats,
      overscaledTiles: stats.overscaledTiles,
    }
    const manifest = readManifest(dir)
    manifest.regions[archive.name] = next
    writeManifest(dir, manifest)

    const built: ArchiveReport = {
      name: archive.name,
      file,
      bytes: bytes.length,
      tiles: tiles.length,
      tilesByZoom: next.tilesByZoom,
      classShare: next.classShare,
      edgeRepeats: stats.edgeRepeats,
      overscaledTiles: stats.overscaledTiles,
      requests: http.stats.requests - requests,
      downloadedBytes: http.stats.bytes - bytesBefore,
      seconds: (performance.now() - started) / 1000,
    }
    log(
      `${archive.name}: ${(bytes.length / 1e6).toFixed(1)} MB, ${tiles.length} tiles, ` +
        `${built.requests} requests, ${(built.downloadedBytes / 1e6).toFixed(1)} MB, ` +
        `${built.seconds.toFixed(0)} s`,
    )
    report.built.push(built)
  }
  const onDisk = archives.map((archive) => {
    const file = outputFile(archive)
    return { file, bytes: statSync(join(dir, file)).size }
  })
  report.warnings = oversizeWarnings(onDisk, options.maxArchiveBytes)
  return report
}
