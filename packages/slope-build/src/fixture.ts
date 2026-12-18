import { closeSync, openSync, readSync } from 'node:fs'
import type { TileId } from '@ubac/map-engine/slope'
import type { PMTiles, RangeResponse, Source } from 'pmtiles'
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

/** The Aneto summit, its glacier and north face: every class, 12% of it at 45 degrees or more. */
export const FIXTURE_STEEP: TileId = { z: 13, x: 4110, y: 3021 }
/** Tarbes town centre, on the Adour plain north of the Pyrenees: no pixel at 30 degrees or more. */
export const FIXTURE_FLAT: TileId = { z: 13, x: 4097, y: 3002 }

/** Which build the tiles come from, from the data folder's manifest. */
export interface FixtureVersion {
  file: string
  builtAt: string
  /** ETag of the Mapterhorn archive the tiles were computed from. */
  sourceEtag: string | null
  sourceLastModified: string | null
}

export interface FixtureOptions {
  version: FixtureVersion
  steep?: TileId
  flat?: TileId
  pyramidZoom?: number
  maxBytes?: number
}

/** The steep tile, its parents down to `pyramidZoom`, then the flat tile. */
export function fixtureTiles(steep: TileId, flat: TileId, pyramidZoom: number): TileId[] {
  const out: TileId[] = []
  for (let z = steep.z, x = steep.x, y = steep.y; z >= pyramidZoom; z--, x >>= 1, y >>= 1)
    out.push({ z, x, y })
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

const key = (t: TileId) => `${t.z}/${t.x}/${t.y}`

/**
 * Copies the fixture tiles out of a built archive into a new archive. Metadata, bounds and
 * centre are the source's, plus a `fixture` entry naming the build and the tiles. Fails when a
 * tile is missing, when the flat tile is not all class 0 or the steep one is, and above the size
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
  if (classesOf(steep).every((c) => c === 0))
    throw new Error(`Steep tile ${key(steep)} has no pixel of class 1 or more`)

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
