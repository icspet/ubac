import { PMTiles } from 'pmtiles'
import { MAPTERHORN_BASE, MAPTERHORN_PLANET } from '../sources'
import type { DecodedImage, TileId } from './core'
import { isNotFound } from './not-found'
import { decodeTerrariumTile } from './terrarium'

const TILE_SIZE = 512
/** Highest zoom of `planet.pmtiles`. Finer tiles come from the regional archives. */
export const PLANET_MAX_ZOOM = 12
/** Zoom of the tile that names a regional archive (`6-X-Y.pmtiles`). */
const REGION_ZOOM = 6

/** Where the pixels of a DEM tile really come from. */
export type DemTileSource = 'planet' | 'regional' | 'planet-overscaled'

export interface DemTile {
  data: ArrayBuffer
  /** Zoom of the data behind the pixels. Lower than the requested zoom when overscaled. */
  dataZoom: number
  source: DemTileSource
}

/** The part of PMTiles the source needs, so tests can stand in an archive. */
export interface DemArchive {
  getHeader: () => Promise<unknown>
  getZxy: (
    z: number,
    x: number,
    y: number,
    signal?: AbortSignal,
  ) => Promise<{ data: ArrayBuffer } | undefined>
}

export interface DemSourceDeps {
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  encodePng: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ArrayBuffer>
  planetUrl?: string
  /** Regional archive URL for a region tile. Defaults to Mapterhorn `6-X-Y.pmtiles`. */
  regionalUrl?: (x: number, y: number) => string
  /** Opens an archive. Called once per URL while the archive stays usable. */
  openArchive?: (url: string) => DemArchive
}

export function regionalArchiveUrl(x: number, y: number, base = MAPTERHORN_BASE): string {
  return `${base}${REGION_ZOOM}-${x}-${y}.pmtiles`
}

/** The regional archive tile (z6) that holds a tile of zoom 6 or more. */
export function regionOf({ z, x, y }: TileId): { x: number; y: number } {
  if (z < REGION_ZOOM) throw new Error(`Zoom ${z} is above the regional archive zoom`)
  return {
    x: Math.floor(x / 2 ** (z - REGION_ZOOM)),
    y: Math.floor(y / 2 ** (z - REGION_ZOOM)),
  }
}

/** The square of a planet tile that a finer tile covers. See `overscaleWindow`. */
export interface OverscaleWindow {
  parent: TileId
  scale: number
  x0: number
  y0: number
  size: number
}

/**
 * The coarser tile (the planet's z12 unless `parentZoom` says otherwise) that stands in for a finer
 * tile, and the square of it that the finer tile covers: `size` pixels from (`x0`, `y0`), to be
 * upsampled by `scale` to the tile size.
 */
export function overscaleWindow(tile: TileId, parentZoom = PLANET_MAX_ZOOM): OverscaleWindow {
  const shift = tile.z - parentZoom
  if (shift < 1) throw new Error(`Zoom ${tile.z} needs no overscale`)
  const scale = 2 ** shift
  const size = TILE_SIZE / scale
  return {
    parent: {
      z: parentZoom,
      x: Math.floor(tile.x / scale),
      y: Math.floor(tile.y / scale),
    },
    scale,
    x0: (tile.x % scale) * size,
    y0: (tile.y % scale) * size,
    size,
  }
}

/** Terrarium RGB for an elevation in metres (alpha 255). */
function encodeTerrarium(metres: number, out: Uint8ClampedArray, offset: number): void {
  const v = Math.round((metres + 32768) * 256)
  out[offset] = Math.floor(v / 65536) % 256
  out[offset + 1] = Math.floor(v / 256) % 256
  out[offset + 2] = v % 256
  out[offset + 3] = 255
}

/**
 * Elevation of pixel (`i`, `j`) of an overscaled tile, rounded to the 1/256 m step of Terrarium,
 * so it is exactly what decoding the tile `overscaleTerrarium` makes would give. `parentAt`
 * reads the parent's elevation and clamps to its edge. The point readout uses it to read a few
 * pixels without making the whole tile.
 */
export function overscaledElevation(
  parentAt: (px: number, py: number) => number,
  win: Pick<OverscaleWindow, 'scale' | 'x0' | 'y0'>,
  i: number,
  j: number,
): number {
  const sy = win.y0 + (j + 0.5) / win.scale - 0.5
  const y0 = Math.floor(sy)
  const fy = sy - y0
  const sx = win.x0 + (i + 0.5) / win.scale - 0.5
  const x0 = Math.floor(sx)
  const fx = sx - x0
  const top = parentAt(x0, y0) * (1 - fx) + parentAt(x0 + 1, y0) * fx
  const bottom = parentAt(x0, y0 + 1) * (1 - fx) + parentAt(x0 + 1, y0 + 1) * fx
  return Math.round((top * (1 - fy) + bottom * fy + 32768) * 256) / 256 - 32768
}

/**
 * Upsamples a square window of a Terrarium tile to the full tile size. Elevations (not the
 * colour channels) are interpolated bilinearly between pixel centres, so a ramp stays a ramp.
 * Samples at the window edge read the parent's pixels just outside it, clamped to the parent.
 * `clamp` (the default, what the slope build and the readout do) repeats the last pixel past the
 * parent's edge, so two neighbouring parents meet with a flat strip. `extend` carries the last
 * gradient on instead: the relief uses it, because at z15 the flat strip would show as a step.
 */
export function overscaleTerrarium(
  parent: DecodedImage,
  win: Pick<OverscaleWindow, 'scale' | 'x0' | 'y0'>,
  edge: 'clamp' | 'extend' = 'clamp',
): Uint8ClampedArray {
  const { width, height } = parent
  const elevation = decodeTerrariumTile(parent.data)
  const out = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4)
  const inside = (px: number, py: number) =>
    elevation[
      Math.min(height - 1, Math.max(0, py)) * width + Math.min(width - 1, Math.max(0, px))
    ] ?? 0
  /** One pixel past an edge: the last gradient carried on. */
  const past = (p: number, size: number, read: (p: number) => number) => {
    if (p < 0) return 2 * read(0) - read(1)
    if (p >= size) return 2 * read(size - 1) - read(size - 2)
    return read(p)
  }
  const at =
    edge === 'clamp'
      ? inside
      : (px: number, py: number) => past(py, height, (y) => past(px, width, (x) => inside(x, y)))
  for (let j = 0; j < TILE_SIZE; j++) {
    for (let i = 0; i < TILE_SIZE; i++) {
      encodeTerrarium(overscaledElevation(at, win, i, j), out, (j * TILE_SIZE + i) * 4)
    }
  }
  return out
}

/**
 * Where the DEM data of a tile comes from, before any decoding: the tile's own bytes, or the
 * bytes of the planet tile that stands in for it and the window of it to overscale.
 */
export type DemData =
  | { source: 'planet' | 'regional'; dataZoom: number; data: ArrayBuffer }
  | { source: 'planet-overscaled'; dataZoom: number; parent: ArrayBuffer; window: OverscaleWindow }

/** Finest zoom the relief reads (spec 005, FR-001). */
export const RELIEF_MAX_ZOOM = 15

/** What the relief draws for a tile: its own bytes, or a coarser tile and the window of it. */
export interface ReliefData {
  data: ArrayBuffer
  /** Zoom of the tile the bytes are. */
  dataZoom: number
  /** Set when `data` is a coarser tile: the part to resample. */
  window?: OverscaleWindow
  /** Set when a finer read failed, so this is coarser than it should be and must not be kept. */
  failure?: unknown
}

/**
 * DEM tiles for the slope layer. Up to z12 they come from `planet.pmtiles`. From z13 they come
 * from the regional Mapterhorn archive of the tile. When that archive does not exist (404 on
 * its header) or has no such tile, the z12 planet tile stands in, overscaled, with no error.
 * Any other failure (network, 5xx, a 404 on tile data) rejects. MapLibre 6.22 then marks the
 * tile errored and loads it again only on a later request for it or a source `reload()`; the
 * archive is opened afresh for that request, because PMTiles keeps a failed header read for good.
 * One PMTiles instance per archive.
 */
export function createDemSource(deps: DemSourceDeps) {
  const planetUrl = deps.planetUrl ?? MAPTERHORN_PLANET
  const regionalUrl = deps.regionalUrl ?? regionalArchiveUrl
  const open = deps.openArchive ?? ((url: string) => new PMTiles(url))
  const archives = new Map<string, DemArchive>()
  /** Regional archives whose header answered 404: not asked again. */
  const absent = new Set<string>()

  const archive = (url: string) => {
    let a = archives.get(url)
    if (!a) {
      a = open(url)
      archives.set(url, a)
    }
    return a
  }

  /** Forgets a failed instance, unless a newer one has already replaced it. */
  const drop = (url: string, instance: DemArchive) => {
    if (archives.get(url) === instance) archives.delete(url)
  }

  async function planetTile(tile: TileId, signal?: AbortSignal): Promise<ArrayBuffer | undefined> {
    const instance = archive(planetUrl)
    try {
      return (await instance.getZxy(tile.z, tile.x, tile.y, signal))?.data
    } catch (error) {
      signal?.throwIfAborted()
      drop(planetUrl, instance)
      throw error
    }
  }

  /** Deepest zoom of the planet archive: z12 for Mapterhorn's, maybe less for a cut of it. */
  async function planetMaxZoom(signal?: AbortSignal): Promise<number> {
    const instance = archive(planetUrl)
    try {
      const header = (await instance.getHeader()) as { maxZoom?: number }
      return Math.min(header.maxZoom ?? PLANET_MAX_ZOOM, PLANET_MAX_ZOOM)
    } catch (error) {
      signal?.throwIfAborted()
      drop(planetUrl, instance)
      throw error
    }
  }

  /** The regional archive over a tile with its header read, or undefined when there is none. */
  async function openRegional(tile: TileId, signal?: AbortSignal) {
    const region = regionOf(tile)
    const url = regionalUrl(region.x, region.y)
    if (absent.has(url)) return undefined
    const instance = archive(url)
    try {
      await instance.getHeader()
      return { url, instance }
    } catch (error) {
      if (isNotFound(error)) {
        absent.add(url)
        drop(url, instance)
        return undefined
      }
      signal?.throwIfAborted()
      drop(url, instance)
      throw error
    }
  }

  async function regionalTile(
    tile: TileId,
    signal?: AbortSignal,
  ): Promise<ArrayBuffer | undefined> {
    const region = await openRegional(tile, signal)
    if (!region) return undefined
    try {
      return (await region.instance.getZxy(tile.z, tile.x, tile.y, signal))?.data
    } catch (error) {
      signal?.throwIfAborted()
      drop(region.url, region.instance)
      throw error
    }
  }

  async function getDemData(tile: TileId, signal?: AbortSignal): Promise<DemData | undefined> {
    if (tile.z <= PLANET_MAX_ZOOM) {
      const data = await planetTile(tile, signal)
      return data ? { source: 'planet', dataZoom: tile.z, data } : undefined
    }
    const data = await regionalTile(tile, signal)
    if (data) return { source: 'regional', dataZoom: tile.z, data }
    const window = overscaleWindow(tile)
    const parent = await planetTile(window.parent, signal)
    if (!parent) return undefined
    return { source: 'planet-overscaled', dataZoom: PLANET_MAX_ZOOM, parent, window }
  }

  async function getDemTile(tile: TileId, signal?: AbortSignal): Promise<DemTile | undefined> {
    const dem = await getDemData(tile, signal)
    if (!dem) return undefined
    if (dem.source !== 'planet-overscaled') return dem
    const parent = await deps.decodeImage(dem.parent)
    signal?.throwIfAborted()
    const rgba = overscaleTerrarium(parent, dem.window)
    const data = await deps.encodePng(rgba, TILE_SIZE, TILE_SIZE)
    return { data, dataZoom: dem.dataZoom, source: dem.source }
  }

  /**
   * The finest elevation there is for a tile: up to z12 the planet's tile; above, the regional
   * tile, or the finest parent that exists. A 404 or an absent tile means there is no fine data
   * there. A failed read is not that: the climb goes on to coarser data and reports it in
   * `failure`, and with nothing coarser to show it rejects, so it never turns into flat ground.
   * Undefined when nothing has the place at all. Rejects when the planet read fails.
   */
  async function getReliefData(
    tile: TileId,
    signal?: AbortSignal,
  ): Promise<ReliefData | undefined> {
    let failure: unknown
    let regional = false
    if (tile.z > PLANET_MAX_ZOOM) {
      try {
        // Every level is in the same archive: when it cannot be opened, none is asked for.
        regional = (await openRegional(tile, signal)) !== undefined
      } catch (error) {
        signal?.throwIfAborted()
        failure = error
      }
    }
    for (let z = tile.z; regional && z > PLANET_MAX_ZOOM; z--) {
      const window = z === tile.z ? undefined : overscaleWindow(tile, z)
      try {
        const data = await regionalTile(window?.parent ?? tile, signal)
        if (data) {
          return { data, dataZoom: z, ...(window && { window }), ...(failure ? { failure } : {}) }
        }
      } catch (error) {
        signal?.throwIfAborted()
        failure ??= error
      }
    }
    const top = await planetMaxZoom(signal)
    const window = tile.z > top ? overscaleWindow(tile, top) : undefined
    const data = await planetTile(window?.parent ?? tile, signal)
    if (!data) {
      if (failure) throw failure
      return undefined
    }
    const dataZoom = window ? top : tile.z
    return { data, dataZoom, ...(window && { window }), ...(failure ? { failure } : {}) }
  }

  return {
    getReliefData,
    getDemTile,
    /** Whether the regional archive over a tile is known not to exist. */
    regionalAbsent: (tile: TileId) => {
      const region = regionOf(tile)
      return absent.has(regionalUrl(region.x, region.y))
    },
    /**
     * The same tiles as `getDemTile`, without decoding or re-encoding: an overscaled tile comes
     * back as its planet parent's bytes and the window, for a reader that needs a few pixels.
     */
    getDemData,
    /** Raw DEM tile bytes, or undefined when the archive has no such tile. */
    getTile: async (tile: TileId, signal?: AbortSignal) => (await getDemTile(tile, signal))?.data,
  }
}
