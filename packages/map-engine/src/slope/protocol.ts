import { addProtocol } from 'maplibre-gl'
import { PMTiles } from 'pmtiles'
import { MAPTERHORN_PLANET } from '../sources'
import { slopeColor } from './classify'
import { metersPerPixel, slopeDegrees } from './slope'
import { decodeTerrariumTile } from './terrarium'

const TILE_SIZE = 512
const MAX_LATITUDE = 85.0511

export interface TileId {
  z: number
  x: number
  y: number
}

export interface DecodedImage {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Everything that touches the network or the browser, injected so the core stays pure. */
export interface SlopeTileDeps {
  /** Raw DEM tile bytes (Terrarium WebP or PNG), or undefined when the archive has no such tile. */
  getTile: (tile: TileId, signal?: AbortSignal) => Promise<ArrayBuffer | undefined>
  decodeImage: (bytes: ArrayBuffer) => Promise<DecodedImage>
  encodePng: (rgba: Uint8ClampedArray, width: number, height: number) => Promise<ArrayBuffer>
}

/** Parses `ubac-slope://z/x/y`. */
export function parseSlopeUrl(url: string): TileId {
  const m = /^ubac-slope:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
  if (!m) throw new Error(`Expected ubac-slope://z/x/y, got ${url}`)
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (x >= 2 ** z || y >= 2 ** z) throw new Error(`Tile ${x}/${y} is outside zoom ${z}`)
  return { z, x, y }
}

/** Latitude of the middle of a Web Mercator tile row, clamped so cos(lat) never reaches 0. */
export function tileCentreLatitude(z: number, y: number): number {
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / 2 ** z
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI
  return Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))
}

/** Slope PNG for one tile. A tile missing from the archive gives a fully transparent PNG. */
export async function slopeTilePng(
  tile: TileId,
  deps: SlopeTileDeps,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const bytes = await deps.getTile(tile, signal)
  if (!bytes) {
    return deps.encodePng(new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4), TILE_SIZE, TILE_SIZE)
  }
  const { data, width, height } = await deps.decodeImage(bytes)
  signal?.throwIfAborted()
  const cell = metersPerPixel(tileCentreLatitude(tile.z, tile.y), tile.z)
  const slope = slopeDegrees(decodeTerrariumTile(data), width, height, cell)
  const rgba = new Uint8ClampedArray(slope.length * 4)
  for (let i = 0; i < slope.length; i++) rgba.set(slopeColor(slope[i] ?? 0), i * 4)
  return deps.encodePng(rgba, width, height)
}

// Elevation lives in the RGB values, so the browser must not colour-manage or premultiply them.
// Browsers that add fingerprinting noise to getImageData (Brave, Firefox with
// resistFingerprinting) will corrupt elevation here.
async function decodeImage(bytes: ArrayBuffer): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(new Blob([bytes]), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  })
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('2D canvas is not available')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  return { data, width, height }
}

async function encodePng(rgba: Uint8ClampedArray, width: number, height: number) {
  const image = new ImageData(new Uint8ClampedArray(rgba), width, height)
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('2D canvas is not available')
    ctx.putImageData(image, 0, 0)
    return (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer()
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2D canvas is not available')
  ctx.putImageData(image, 0, 0)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('PNG encoding failed')
  return blob.arrayBuffer()
}

const archives = new Map<string, PMTiles>()

/** Browser DEM access shared by the slope protocol and the point readout: one archive per URL. */
export function browserDemDeps(demUrl: string = MAPTERHORN_PLANET): SlopeTileDeps {
  let archive = archives.get(demUrl)
  if (!archive) {
    archive = new PMTiles(demUrl)
    archives.set(demUrl, archive)
  }
  const source = archive
  return {
    getTile: async ({ z, x, y }, signal) => (await source.getZxy(z, x, y, signal))?.data,
    decodeImage,
    encodePng,
  }
}

/** Registers `ubac-slope://z/x/y`, reading DEM tiles from a PMTiles archive. */
export function registerSlopeProtocol(demUrl: string = MAPTERHORN_PLANET): void {
  const deps = browserDemDeps(demUrl)
  addProtocol('ubac-slope', async (params, abort) => ({
    data: await slopeTilePng(parseSlopeUrl(params.url), deps, abort.signal),
  }))
}
