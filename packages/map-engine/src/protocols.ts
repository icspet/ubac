import { type AddProtocolAction, addProtocol } from 'maplibre-gl'
import { FetchSource, PMTiles, Protocol } from 'pmtiles'
import { readHeadOnce } from './archive-head'
import { createMapterhornViewSource, type ViewSource } from './coverage'
import { shareTiles } from './shared-tiles'
import { decodeImage, encodePng } from './slope/browser-image'
import { type ClassSource, createClassSource } from './slope/class-source'
import { type CoverageChecker, createCoverageChecker, type ViewCoverage } from './slope/coverage'
import { createDemSource, type DemArchive } from './slope/dem-source'
import { type Risc, recolourClassTile } from './slope/palette'
import { createPointReader } from './slope/point'
import { MAPTERHORN_PLANET } from './sources'

let registered = false
let classSource: ClassSource | undefined
let checkCoverage: CoverageChecker | undefined
let pmtiles: Protocol | undefined

const DEM_TILES = `pmtiles://${MAPTERHORN_PLANET}/`
/** Elevation tiles kept for the other source: about a hundred, at 165 KB each. */
const DEM_KEPT_BYTES = 16 * 1024 * 1024

/** The planet keeps its header, its metadata and the directory of z0 to z6 in its first 19 KB. */
const DEM_HEAD_BYTES = 32 * 1024
const planet = readHeadOnce(new FetchSource(MAPTERHORN_PLANET), DEM_HEAD_BYTES)

/** The page's `pmtiles://` protocol, made on first use so the readout can share its archives. */
const pmtilesProtocol = () => {
  if (!pmtiles) {
    pmtiles = new Protocol({ metadata: true })
    pmtiles.add(new PMTiles(planet))
  }
  return pmtiles
}

/**
 * Starts to read the index of the elevation archive, so that it is there when the map asks for its
 * first tiles. Call it as soon as the script runs: making the map takes a phone about a second.
 */
export function openRelief(): void {
  // The map reports the error. It reads the head again if this fails before it asks; if it was
  // already waiting, PMTiles keeps the failure until the page reloads, as with its own read.
  planet.getBytes(0, DEM_HEAD_BYTES).catch(() => {})
}

export interface ProtocolOptions {
  /** Folder URL of the slope archives. Unset or empty: `/slope-data/`. */
  slopeBaseUrl?: string | undefined
  /** Colours for the slope classes in place of the `risc` tokens. For tests only. */
  slopeColours?: Risc | undefined
}

/** Registers the `pmtiles://` and `ubac-slope://` protocols once per page. */
export function registerProtocols(options: ProtocolOptions = {}): void {
  if (registered) return
  const { tile: anyTile, tilev4: readTile } = pmtilesProtocol()
  const demTile = shareTiles(async (url, signal) => {
    const abort = new AbortController()
    signal.addEventListener('abort', () => abort.abort(signal.reason), { once: true })
    const tile = await readTile({ url, type: 'arrayBuffer' }, abort)
    return {
      data: tile.data as Uint8Array | null,
      cacheControl: tile.cacheControl ?? null,
      expires: tile.expires ?? null,
    }
  }, DEM_KEPT_BYTES)
  addProtocol('pmtiles', (params, abort) =>
    params.type !== 'json' && params.url.startsWith(DEM_TILES)
      ? // MapLibre's type leaves out the null that PMTiles answers for a tile that does not exist.
        (demTile(params.url, abort.signal) as ReturnType<AddProtocolAction>)
      : anyTile(params, abort),
  )
  // Precomputed class tiles, read from the slope archives.
  const source = createClassSource({ baseUrl: options.slopeBaseUrl })
  addProtocol('ubac-slope', async (params, abort) => {
    const bytes = await source.load(params.url, abort.signal)
    // The archives carry the `risc` colours too; this overrides them, so the tokens are the
    // only source of what is shown. It runs on the main thread, so the perf e2e reads its time
    // from the `ubac:slope-palette` measure (constitution V: under 4 ms).
    const start = performance.now()
    const data = recolourClassTile(bytes, options.slopeColours)
    if (data.byteLength > 0)
      performance.measure('ubac:slope-palette', { start, duration: performance.now() - start })
    return { data }
  })
  classSource = source
  checkCoverage = createCoverageChecker(source)
  registered = true
}

/**
 * The class source behind `ubac-slope://`, for coverage: `onCoverage` reports `data`, `no-data` or
 * `error` for each tile the layer reads, and `getClassTile` and `hasClassTile` check any tile. Undefined before
 * `registerProtocols`.
 */
export function slopeClassSource(): ClassSource | undefined {
  return classSource
}

/**
 * Whether the slope archives cover every `[lng, lat]` point given (the sampled view points): `outside` when one has no tile or its read failed. Rejects when `signal` aborts, and
 * before `registerProtocols`.
 */
export function slopeViewCoverage(
  points: readonly (readonly [number, number])[],
  signal?: AbortSignal,
): Promise<ViewCoverage> {
  if (!checkCoverage) return Promise.reject(new Error('registerProtocols has not run'))
  return checkCoverage(points, signal)
}

let viewSourceReader: ReturnType<typeof createMapterhornViewSource> | undefined

/**
 * The source and resolution of the elevation data under a point, from Mapterhorn's coverage
 * tiles and `attribution.json` (T016). `unknown` on any failure, with the reason; it rejects only
 * when `signal` aborts. Never part of tile loading, so it cannot block the layer.
 */
export function viewSource(lng: number, lat: number, signal?: AbortSignal): Promise<ViewSource> {
  viewSourceReader ??= createMapterhornViewSource((url) => new PMTiles(url))
  return viewSourceReader(lng, lat, signal)
}

/**
 * One PMTiles instance per archive URL for the page: the terrain and hillshade sources read the
 * planet through `pmtiles://`, and the readout reads it through the same instance, so the header
 * and directories are fetched once. `dem-source` opens an archive again only after a failed
 * read, and PMTiles keeps a failed header for good, so that second call gets a fresh instance,
 * which also replaces the failed one for the map.
 */
const handedOut = new WeakSet<PMTiles>()
function sharedArchive(url: string): DemArchive {
  const protocol = pmtilesProtocol()
  let archive = protocol.get(url)
  if (!archive || handedOut.has(archive)) {
    archive = new PMTiles(url === MAPTERHORN_PLANET ? planet : url)
    protocol.add(archive)
  }
  handedOut.add(archive)
  return archive
}

/**
 * The app's point readout: elevation and slope at a point from the z13 DEM, through the page's
 * shared archives. See `createPointReader`.
 *
 * A second `browserPointReader()`, for example after a Vite HMR reload, swaps the map's planet
 * instance (`sharedArchive` makes a new one once the first was handed out) and costs one header
 * refetch. The behaviour is deliberate.
 */
export function browserPointReader() {
  const dem = createDemSource({ decodeImage, encodePng, openArchive: sharedArchive })
  return createPointReader({ dem, decodeImage })
}
