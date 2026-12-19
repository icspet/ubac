import { closeSync, existsSync, openSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { TileId } from '@ubac/map-engine/slope'
import { PMTiles, type RangeResponse, type Source } from 'pmtiles'
import { readManifest } from './manifest'
import { type PmtilesTile, writePmtiles } from './pmtiles-writer'
import { readClassPng } from './png'
import { PYRAMID_ZOOM } from './regions'

/**
 * The fixture archive for CI and the e2e tests (T027): a few tiles copied byte for byte from a
 * built `slope-6-X-Y.pmtiles`, so the client opens it exactly as it opens a real one.
 */

/** 500 KB. The test of the committed file and `buildFixture` both fail above it. */
export const FIXTURE_MAX_BYTES = 500_000

/** The z6 archive both tiles come from; the fixture keeps its name so the client finds it. */
export const FIXTURE_ARCHIVE = '6-32-23'
export const FIXTURE_FILE = `slope-${FIXTURE_ARCHIVE}.pmtiles`
export const FIXTURE_DIR = new URL('../../../apps/web/e2e/fixtures/slope/', import.meta.url)

/**
 * The Aneto summit, its glacier and north face (every class, 12% of it at 45 degrees or more),
 * with the Maladeta tile to the west and the next tile east: one z13 tile is 1024 px wide at
 * z14, the e2e viewport 1440 px.
 */
export const FIXTURE_STEEP: readonly TileId[] = [
  { z: 13, x: 4109, y: 3021 },
  { z: 13, x: 4110, y: 3021 },
  { z: 13, x: 4111, y: 3021 },
]
/** Tarbes town centre, on the Adour plain north of the Pyrenees: no pixel at 30 degrees or more. */
export const FIXTURE_FLAT: TileId = { z: 13, x: 4097, y: 3002 }

const key = (t: TileId) => `${t.z}/${t.x}/${t.y}`

/** Which build the tiles come from, from the data folder's manifest. */
export interface FixtureVersion {
  file: string
  builtAt: string
  node: string
  /** Code and threshold hash the archive was built with. */
  codeHash: string
  /** ETag of the Mapterhorn archive the tiles were computed from. */
  sourceEtag: string | null
  sourceLastModified: string | null
}

export interface FixtureOptions {
  version: FixtureVersion
  steep?: readonly TileId[]
  flat?: TileId
  pyramidZoom?: number
  maxBytes?: number
}

/** The steep tiles, their parents down to `pyramidZoom` level by level, each once, then the flat tile. */
export function fixtureTiles(
  steep: readonly TileId[],
  flat: TileId,
  pyramidZoom: number,
): TileId[] {
  const out: TileId[] = []
  let level = [...steep]
  while (level.length > 0 && (level[0] as TileId).z >= pyramidZoom) {
    out.push(...level)
    const parents = new Map<string, TileId>()
    for (const t of level) {
      const p = { z: t.z - 1, x: t.x >> 1, y: t.y >> 1 }
      parents.set(key(p), p)
    }
    level = [...parents.values()]
  }
  out.push(flat)
  return out
}

export function checkFixtureSize(bytes: Uint8Array, maxBytes: number = FIXTURE_MAX_BYTES): void {
  if (bytes.length > maxBytes)
    throw new Error(
      `The fixture is ${bytes.length} bytes, over the limit of ${maxBytes}: choose lighter tiles`,
    )
}

/** A `pmtiles` source over a local file, read by range like the client reads a URL. */
export function fileSource(path: string): Source & { close: () => void } {
  let fd: number | undefined
  return {
    getKey: () => path,
    getBytes: async (offset, length): Promise<RangeResponse> => {
      fd ??= openSync(path, 'r')
      const buffer = Buffer.alloc(length)
      const read = readSync(fd, buffer, 0, length, offset)
      return { data: buffer.buffer.slice(0, read) }
    },
    close: () => {
      if (fd !== undefined) closeSync(fd)
      fd = undefined
    },
  }
}

/**
 * Class indices (0 to 4, row-major) of a tile of the committed fixture, or undefined when the
 * fixture does not have it. The point readout e2e compares the card with them (SC-009).
 */
export async function committedFixtureClasses(tile: TileId): Promise<Uint8Array | undefined> {
  const file = fileSource(fileURLToPath(new URL(FIXTURE_FILE, FIXTURE_DIR)))
  try {
    const got = await new PMTiles(file).getZxy(tile.z, tile.x, tile.y)
    return got ? readClassPng(new Uint8Array(got.data)).indices : undefined
  } finally {
    file.close()
  }
}

/**
 * Copies the fixture tiles out of a built archive into a new archive. Metadata, bounds and
 * centre are the source's, plus a `fixture` entry naming the build and the tiles. Fails when a
 * tile is missing, when the flat tile is not all class 0 or a steep one is, and above the size
 * limit.
 */
export async function buildFixture(source: PMTiles, options: FixtureOptions): Promise<Uint8Array> {
  const steep = options.steep ?? FIXTURE_STEEP
  const flat = options.flat ?? FIXTURE_FLAT
  const wanted = fixtureTiles(steep, flat, options.pyramidZoom ?? PYRAMID_ZOOM)
  const header = await source.getHeader()
  const metadata = (await source.getMetadata()) as Record<string, unknown>

  const tiles: PmtilesTile[] = []
  for (const t of wanted) {
    const got = await source.getZxy(t.z, t.x, t.y)
    if (!got) throw new Error(`Tile ${key(t)} is not in the source archive`)
    tiles.push({ ...t, data: new Uint8Array(got.data) })
  }
  const classesOf = (t: TileId) =>
    readClassPng(tiles.find((tile) => key(tile) === key(t))?.data as Uint8Array).indices
  if (classesOf(flat).some((c) => c !== 0))
    throw new Error(`Flat tile ${key(flat)} is not all class 0`)
  for (const t of steep)
    if (classesOf(t).every((c) => c === 0))
      throw new Error(`Steep tile ${key(t)} has no pixel of class 1 or more`)

  const bytes = writePmtiles(tiles, {
    metadata: { ...metadata, fixture: { ...options.version, tiles: wanted.map(key) } },
    bounds: {
      west: header.minLon,
      south: header.minLat,
      east: header.maxLon,
      north: header.maxLat,
    },
    center: { lon: header.centerLon, lat: header.centerLat, zoom: header.centerZoom },
  })
  checkFixtureSize(bytes, options.maxBytes)
  return bytes
}

/**
 * Finds the built archive in the data folder and the version of its build in the manifest.
 * Fails when the folder or the archive's entry is missing, when the entry is for another file,
 * when it has no source entry for the archive, and when the archive was built with other code
 * (unless `allowStale`), so a fixture never mixes old tiles with new code without saying so.
 */
export function readFixtureInput(
  dir: string,
  options: { codeHash: string; allowStale?: boolean },
): { path: string; version: FixtureVersion } {
  if (!existsSync(dir))
    throw new Error(
      `Data folder ${dir} not found: set UBAC_SLOPE_DIR or run pnpm slope:build --region pyrenees`,
    )
  const entry = readManifest(dir).regions[FIXTURE_ARCHIVE]
  if (!entry) throw new Error(`${FIXTURE_ARCHIVE} is not in the manifest of ${dir}: build it first`)
  const path = join(dir, entry.file)
  const size = existsSync(path) ? statSync(path).size : undefined
  if (size !== entry.bytes)
    throw new Error(
      `${path} is ${size ?? 'missing, not'} bytes but the manifest says ${entry.bytes}: the manifest is not for this file`,
    )
  const source = entry.sources.find((s) => s.name === FIXTURE_ARCHIVE)
  if (!source)
    throw new Error(`The manifest entry of ${entry.file} has no source ${FIXTURE_ARCHIVE}`)
  if (entry.codeHash !== options.codeHash && !options.allowStale)
    throw new Error(
      `${entry.file} was built with code ${entry.codeHash.slice(0, 12)}, the code is now ` +
        `${options.codeHash.slice(0, 12)}: rebuild with pnpm slope:build --region pyrenees --force, ` +
        'or pass --allow-stale',
    )
  return {
    path,
    version: {
      file: entry.file,
      builtAt: entry.builtAt,
      node: entry.node,
      codeHash: entry.codeHash,
      sourceEtag: source.etag,
      sourceLastModified: source.lastModified,
    },
  }
}

const VERSION_HEADING = '## Versió de la font'

/** Rewrites the README section from its version heading to the end; the rest stays as written. */
export function writeReadmeVersion(
  readme: string,
  version: FixtureVersion,
  bytes: number,
  tiles: number,
): string {
  const at = readme.indexOf(VERSION_HEADING)
  if (at < 0) throw new Error(`The README has no "${VERSION_HEADING}" section`)
  const lines = [
    VERSION_HEADING,
    '',
    'Aquesta secció la reescriu `pnpm slope:fixture`.',
    '',
    `- Arxiu de prova: ${bytes} bytes, ${tiles} tessel·les.`,
    `- Arxiu d'origen \`${version.file}\`, construït el \`${version.builtAt}\` amb node \`${version.node}\`.`,
    `- Hash del codi i dels llindars: \`${version.codeHash}\`.`,
    `- Mapterhorn \`${FIXTURE_ARCHIVE}.pmtiles\`: ETag \`${version.sourceEtag}\`, modificat el \`${version.sourceLastModified}\`.`,
  ]
  return `${readme.slice(0, at)}${lines.join('\n')}\n`
}
