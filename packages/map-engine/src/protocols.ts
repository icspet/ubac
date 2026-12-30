import { type AddProtocolAction, addProtocol } from 'maplibre-gl'
import { FetchSource, type PMTiles, Protocol } from 'pmtiles'
import { openArchive } from './archive'
import { readHeadOnce } from './archive-head'
import { createMapterhornViewSource, type ViewSource } from './coverage'
import { mapWorker } from './map-worker'
import { createReliefReadAhead } from './relief/read-ahead'
import { reliefLoader } from './relief/relief-loader'
import {
  type ResamplePort,
  type ResampleReply,
  type ResampleRequest,
  resampleClient,
} from './relief/resample-worker'
import { prefetchUrls, type Size } from './reveal/destination'
import type { Destination } from './reveal/reveal'
import { type SharedTiles, shareTiles, type TileCounts, type TileLoader } from './shared-tiles'
import { decodeImage, encodePng, enlarge } from './slope/browser-image'
import {
  type ClassSource,
  createClassSource,
  parseClassUrl,
  SLOPE_BASE_ZOOM,
} from './slope/class-source'
import type { TileId } from './slope/core'
import {
  createDemSource,
  type DemArchive,
  type DemData,
  overscaleWindow,
  PLANET_MAX_ZOOM,
  regionalArchiveUrl,
  regionOf,
} from './slope/dem-source'
import { baseWindow } from './slope/interpolate'
import {
  type PaintPort,
  type PaintReply,
  type PaintRequest,
  paintClient,
} from './slope/paint-worker'
import { type Risc, recolourClassTile } from './slope/palette'
import { createPointReader, READOUT_ZOOM } from './slope/point'
import { forTheMap, slopeLoader } from './slope/slope-loader'
import { MAPTERHORN_BASE } from './sources'
import { createGapFinder, type GapFinder, holesOf } from './unknown/ground'

let registered = false
let classSource: ClassSource | undefined
let slopeTiles: ReturnType<typeof forTheMap> | undefined
let findSlopeGaps: GapFinder | undefined
let pmtiles: Protocol | undefined

/**
 * Elevation tiles kept as read from the archives, for the other relief source, the readout and the
 * finer tiles that are resampled from them.
 */
const DEM_KEPT_BYTES = 32 * 1024 * 1024
/** Resampled tiles kept for the other relief source: 1 MB each, as they are not compressed. */
const RESAMPLED_KEPT_BYTES = 24 * 1024 * 1024
/**
 * Slope tiles kept, so that those read for a destination are there when the map asks: 1 MB each
 * from z13 up, as they are not compressed.
 */
const SLOPE_KEPT_BYTES = 16 * 1024 * 1024
/** The loaders behind `ubac-slope://` and `ubac-relief://`, set by `registerProtocols`. */
let loaders: { slope: SharedTiles; elevation: TileLoader } | undefined

/** The planet keeps its header, its metadata and the directory of z0 to z6 in its first 19 KB. */
const DEM_HEAD_BYTES = 32 * 1024
/** The folder of the elevation archives. `openRelief` sets it. */
let demBase = MAPTERHORN_BASE
const planetUrl = () => `${demBase}planet.pmtiles`
let planetHead: ReturnType<typeof readHeadOnce> | undefined
const planet = () => {
  planetHead ??= readHeadOnce(new FetchSource(planetUrl()), DEM_HEAD_BYTES)
  return planetHead
}

/** The page's `pmtiles://` protocol, made on first use so the readout can share its archives. */
const pmtilesProtocol = () => {
  if (!pmtiles) {
    pmtiles = new Protocol({ metadata: true })
    pmtiles.add(openArchive(planet()))
  }
  return pmtiles
}

/**
 * Starts to read the index of the elevation archive, so that it is there when the map asks for its
 * first tiles. Call it as soon as the script runs: making the map takes a phone about a second.
 *
 * `baseUrl` is the folder with `planet.pmtiles` and the regional `6-X-Y.pmtiles` archives, ending
 * in a slash. Unset or empty: Mapterhorn's server. This is the one place to point at a copy.
 */
export function openRelief(baseUrl?: string | undefined): void {
  demBase = baseUrl || MAPTERHORN_BASE
  // The map reports the error, and reads the head again (`openArchive`).
  planet()
    .getBytes(0, DEM_HEAD_BYTES)
    .catch(() => {})
}

export interface ProtocolOptions {
  /** Folder URL of the slope archives. Unset or empty: `/slope-data/`. */
  slopeBaseUrl?: string | undefined
  /** Colours for the slope classes in place of the `risc` tokens. For tests only. */
  slopeColours?: Risc | undefined
}

/**
 * Times map work on the main thread, for the perf e2e to hold it to its budget (constitution V:
 * under 4 ms).
 */
export function timed<T>(
  name: 'ubac:slope-palette' | 'ubac:slope-hand-over' | 'ubac:winter-hand-over',
  work: () => T,
): T {
  const start = performance.now()
  const result = work()
  performance.measure(name, { start, duration: performance.now() - start })
  return result
}

/** Registers the `pmtiles://`, `ubac-relief://` and `ubac-slope://` protocols once per page. */
export function registerProtocols(options: ProtocolOptions = {}): void {
  if (registered) return
  const protocol = pmtilesProtocol()
  addProtocol('pmtiles', (params, abort) => {
    // Opened here, because the protocol would open it with PMTiles' own memory.
    const url = params.url.replace(/^pmtiles:\/\//, '').replace(/\/\d+\/\d+\/\d+$/, '')
    if (!protocol.get(url)) protocol.add(openArchive(url))
    return protocol.tile(params, abort)
  })
  const relief = shareTiles(
    reliefLoader({
      dem: demSource(),
      resample: resampleClient(() => mapWorker('relief')),
      log: (message) => console.error(message),
    }),
    RESAMPLED_KEPT_BYTES,
  )
  addProtocol(
    'ubac-relief',
    (params, abort) =>
      // MapLibre's type leaves out the null that stands for a tile that does not exist.
      relief(params.url, abort.signal) as ReturnType<AddProtocolAction>,
  )
  // Precomputed class tiles, read from the slope archives.
  const source = createClassSource({ baseUrl: options.slopeBaseUrl })
  const paint = paintClient(() => mapWorker('slope'))
  const slope = shareTiles(
    slopeLoader({
      classes: source,
      getDemData: (tile, signal) => demSource().getDemData(tile, signal),
      paint: (job, signal) => timed('ubac:slope-hand-over', () => paint(job, signal)),
      colours: options.slopeColours,
      log: (message, error) => console.warn(message, error),
    }),
    SLOPE_KEPT_BYTES,
  )
  const shown = forTheMap(slope)
  slopeTiles = shown
  loaders = { slope, elevation: relief }
  addProtocol('ubac-slope', async (params, abort) => {
    const read = await shown.load(params.url, abort.signal)
    const bytes = read.data?.buffer as ArrayBuffer
    if (!read.coarse) return { data: bytes }
    // The archives carry the `risc` colours too; this overrides them, so the tokens are the
    // only source of what is shown.
    const data = bytes.byteLength
      ? timed('ubac:slope-palette', () => recolourClassTile(bytes, options.slopeColours))
      : bytes
    const tile = parseClassUrl(params.url)
    if (tile.z <= SLOPE_BASE_ZOOM) return { data }
    return { data: await enlarge(data, baseWindow(tile), 512) }
  })
  classSource = source
  findSlopeGaps = createGapFinder(
    async (tile, signal) => (await source.hasClassTile(tile, signal)) === 'data',
  )
  registered = true
}

/**
 * The Terrarium image `ubac-relief://` gives the map for a tile, through the same reads and the
 * same resampling, or null where there is no elevation. `coarse` when it was upsampled. For the
 * contour lines. Rejects when only a coarser one could be read in place of one that exists.
 */
export async function reliefImage(tile: TileId, signal: AbortSignal) {
  if (!loaders) throw new Error('registerProtocols has not run')
  const url = `ubac-relief://${tile.z}/${tile.x}/${tile.y}`
  const { data, coarse = false, keep } = await loaders.elevation(url, signal)
  if (coarse && keep === false) throw new Error(`Only a coarser elevation could be read for ${url}`)
  return data && { data: data.buffer as ArrayBuffer, coarse }
}

/**
 * Starts reading the colours of a view at a destination. What is read is kept for when the map
 * asks for it. A failure is not reported here: the map's own request finds it again.
 */
export function prefetchColours(
  view: 'slope' | 'elevation',
  camera: Destination,
  size: Size,
  demTileSize: number,
  signal: AbortSignal,
): void {
  const load = loaders?.[view]
  if (!load) return
  for (const url of prefetchUrls(view, camera, size, demTileSize)) {
    load(url, signal).catch((error) => {
      if (!signal.aborted) console.warn(`Cannot read ahead ${url}:`, error)
    })
  }
}

const regionalUrlOf = (tile: TileId) => {
  const region = regionOf(tile)
  return regionalArchiveUrl(region.x, region.y, demBase)
}
const archiveUrlOf = (tile: TileId) =>
  tile.z <= PLANET_MAX_ZOOM ? planetUrl() : regionalUrlOf(tile)

/** A new instance of an elevation archive, in the place of any the protocol had for it. */
function newArchive(protocol: Protocol, url: string): PMTiles {
  const archive = openArchive(url === planetUrl() ? planet() : url)
  protocol.add(archive)
  return archive
}

let reliefReadAhead: ReturnType<typeof createReliefReadAhead> | undefined

/**
 * Call it when the map comes to rest: reads what a zoom in would wait for before its first relief
 * tile. See `relief/read-ahead.ts`.
 */
export function readAheadRelief(view: { lng: number; lat: number; zoom: number }): void {
  const protocol = pmtilesProtocol()
  reliefReadAhead ??= createReliefReadAhead({
    // Not in Safari or Firefox: there it always reads.
    saveData: () =>
      (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true,
    open: (tile) => {
      if (tile.z > PLANET_MAX_ZOOM && demSource().regionalAbsent(tile)) return undefined
      const url = archiveUrlOf(tile)
      return protocol.get(url) ?? newArchive(protocol, url)
    },
    missing: (tile) => {
      // The planet is not optional: the map reports that for itself.
      if (tile.z > PLANET_MAX_ZOOM) demSource().markRegionalAbsent(tile)
    },
    failed: (tile, archive, error) => {
      const url = archiveUrlOf(tile)
      // A new instance, so that the map reads it again.
      if (protocol.get(url) === archive) newArchive(protocol, url)
      console.warn(`Cannot read ahead the index of ${url}:`, error)
    },
  })
  reliefReadAhead(view)
}

/**
 * The class source behind `ubac-slope://`, for coverage: `onCoverage` reports `data` or `no-data`
 * for each tile the layer reads, and `getClassTile` and `hasClassTile` check any tile. Undefined before
 * `registerProtocols`.
 */
export function slopeClassSource(): ClassSource | undefined {
  return classSource
}

/**
 * Whether a slope tile of z13 or finer shows the classes of the archive because its elevation could
 * not be read: its pixels are then those of z13. For `paintedSlopeZoom`.
 */
export const slopeShowsClasses = (tile: TileId): boolean => slopeTiles?.showsClasses(tile) ?? false

/**
 * The ground under these tiles that the slope archives do not have (spec 021). Rejects when
 * `signal` aborts, and before `registerProtocols`.
 */
export const slopeGaps: GapFinder = (tiles, signal, onPart) =>
  findSlopeGaps?.(tiles, signal, onPart) ??
  Promise.reject(new Error('registerProtocols has not run'))

let viewSourceReader: ReturnType<typeof createMapterhornViewSource> | undefined

/**
 * The source and resolution of the elevation data under a point, from Mapterhorn's coverage
 * tiles and `attribution.json` (T016). `unknown` on any failure, with the reason; it rejects only
 * when `signal` aborts. Never part of tile loading, so it cannot block the layer.
 */
export function viewSource(lng: number, lat: number, signal?: AbortSignal): Promise<ViewSource> {
  viewSourceReader ??= createMapterhornViewSource(openArchive)
  return viewSourceReader(lng, lat, signal)
}

/**
 * One PMTiles instance per archive URL for the page, so the header and directories are fetched
 * once. `dem-source` opens an archive again only after a failed read, and that second call gets a
 * fresh instance.
 */
const handedOut = new WeakSet<PMTiles>()
function sharedArchive(url: string): PMTiles {
  const protocol = pmtilesProtocol()
  let archive = protocol.get(url)
  if (!archive || handedOut.has(archive)) {
    archive = newArchive(protocol, url)
  }
  handedOut.add(archive)
  return archive
}

/** Elevation tiles as read from the archives, shared by the relief and the point readout. */
const demReads = shareTiles(async (key, signal) => {
  const [url = '', z, x, y] = key.split(' ')
  const tile = await pmtilesProtocol().get(url)?.getZxy(Number(z), Number(x), Number(y), signal)
  return { data: tile ? new Uint8Array(tile.data) : null }
}, DEM_KEPT_BYTES)

/**
 * How often a tile was in memory when it was asked for. For the diagnostics panel. The relief is
 * not here: what it passes on without resampling is kept as `elevation`, and would count as a miss.
 */
export const tileCounts = (): Record<string, TileCounts> => ({
  elevation: demReads.counts,
  ...(loaders && { slope: loaders.slope.counts }),
})

/** `sharedArchive`, with its tile reads shared too. */
function demArchive(url: string): DemArchive {
  const archive = sharedArchive(url)
  return {
    getHeader: () => archive.getHeader(),
    getZxy: async (z, x, y, signal) => {
      const read = await demReads(`${url} ${z} ${x} ${y}`, signal ?? new AbortController().signal)
      // `demReads` hands each caller its own copy, so the buffer holds this tile and no more.
      return read.data ? { data: read.data.buffer as ArrayBuffer } : undefined
    },
  }
}

let demTiles: ReturnType<typeof createDemSource> | undefined

/** The page's elevation source, made on first use. */
function demSource() {
  demTiles ??= createDemSource({
    decodeImage,
    encodePng,
    planetUrl: planetUrl(),
    regionalUrl: (x, y) => regionalArchiveUrl(x, y, demBase),
    openArchive: demArchive,
  })
  return demTiles
}

/**
 * The app's point readout: elevation and slope at a point from the z13 DEM, through the reads the
 * relief shares. See `createPointReader`.
 */
export function browserPointReader(): ReturnType<typeof createPointReader> {
  let read: ReturnType<typeof createPointReader> | undefined
  // Made on the first read: a module that asks for a reader runs before `openRelief`.
  return (...point) => {
    read ??= createPointReader({ dem: demSource(), decodeImage })
    return read(...point)
  }
}

/** What is in memory of the elevation of a tile of z13 or under, read nothing. */
function peekDem(tile: TileId): DemData | undefined {
  const bytes = (url: string, { z, x, y }: TileId) => demReads.peek(`${url} ${z} ${x} ${y}`)
  if (tile.z <= PLANET_MAX_ZOOM) {
    const data = bytes(planetUrl(), tile)?.data?.buffer as ArrayBuffer | undefined
    return data && { source: 'planet', dataZoom: tile.z, data }
  }
  const region = regionOf(tile)
  const regional = bytes(regionalArchiveUrl(region.x, region.y, demBase), tile)
  if (regional?.data) {
    return { source: 'regional', dataZoom: tile.z, data: regional.data.buffer as ArrayBuffer }
  }
  // Only where there is no fine data does the planet stand in, as for `getDemData`.
  if (!regional && !demSource().regionalAbsent(tile)) return undefined
  const window = overscaleWindow(tile)
  const parent = bytes(planetUrl(), window.parent)?.data?.buffer as ArrayBuffer | undefined
  return parent && { source: 'planet-overscaled', dataZoom: window.parent.z, parent, window }
}

/**
 * What the terrain filter layer reads (`layers/filter-layer.ts`): the elevation the map and the
 * readout read, and the slope archives: their coverage, and their classes under z13.
 */
export function filterData() {
  return {
    getDem: (tile: TileId, signal: AbortSignal) => demSource().getDemData(tile, signal),
    peekDem,
    onDemRead: demReads.onKeep,
    coverage: async (tile: TileId, signal: AbortSignal) => {
      if (!classSource) throw new Error('registerProtocols has not run')
      return classSource.hasClassTile({ ...tile, z: READOUT_ZOOM }, signal)
    },
    getClasses: async (tile: TileId, signal: AbortSignal) => {
      if (!classSource) throw new Error('registerProtocols has not run')
      return classSource.getClassTile(tile, signal)
    },
    holes: (tile: TileId, signal: AbortSignal) => holesOf(slopeGaps, tile, signal),
  }
}

/** The elevation the sun view reads (`layers/sun-layer.ts`), through the reads the relief shares. */
export function sunRelief(tile: TileId, signal: AbortSignal) {
  return demSource().getReliefData(tile, signal)
}
