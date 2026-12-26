import { chromium } from '@playwright/test'
import { MAPTERHORN_PLANET } from '@ubac/map-engine'
import { PMTiles } from 'pmtiles'
import type { DemData } from '../../../packages/map-engine/src/slope/dem-source'
import { createPointReader, type PixelReading } from '../../../packages/map-engine/src/slope/point'

/** Mapterhorn stores z13 and up in one archive per z6 tile, named `6-X-Y.pmtiles`. */
const regional = (z: number, x: number, y: number) =>
  `https://download.mapterhorn.com/6-${x >> (z - 6)}-${y >> (z - 6)}.pmtiles`

type TileId = { z: number; x: number; y: number }

/** Raw DEM tile bytes of one PMTiles archive, read over range requests as the app reads them. */
export function archiveDeps(url: string) {
  const archive = new PMTiles(url)
  return {
    getTile: async ({ z, x, y }: TileId, signal?: AbortSignal) =>
      (await archive.getZxy(z, x, y, signal))?.data,
  }
}

/** Raw tile bytes as the DEM source the point reader takes: every tile counts as its own data. */
export function rawDem(getTile: (tile: TileId) => Promise<ArrayBuffer | undefined>) {
  return {
    getDemData: async (tile: TileId): Promise<DemData | undefined> => {
      const data = await getTile(tile)
      return data ? { source: 'regional', dataZoom: tile.z, data } : undefined
    },
  }
}

export interface Ubac {
  /** Elevation and Horn slope at a zoom, through the app's `createPointReader`. */
  read: (lng: number, lat: number, zoom: number) => Promise<PixelReading | undefined>
  /** Raw tile bytes, routed to the planet or the regional archive like the app would. */
  getTile: (tile: { z: number; x: number; y: number }) => Promise<ArrayBuffer | undefined>
  /** Bytes fetched since the last call, by zoom. */
  bytes: Map<number, { tiles: number; bytes: number }>
  /** Decode `bytes` in Chromium, timing it. */
  decodeTimed: (bytes: ArrayBuffer) => Promise<number>
  close: () => Promise<void>
}

export async function openUbac(): Promise<Ubac> {
  const browser = await chromium.launch({
    ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
  })
  const page = await browser.newPage()
  const script = `async (b64) => {
    const t0 = performance.now()
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const bitmap = await createImageBitmap(new Blob([raw]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.drawImage(bitmap, 0, 0)
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height)
    const ms = performance.now() - t0
    let binary = ''
    for (let i = 0; i < data.length; i += 8192) binary += String.fromCharCode(...data.subarray(i, i + 8192))
    return { data: btoa(binary), width, height, ms }
  }`
  const run = (b64: string) =>
    page.evaluate(`(${script})(${JSON.stringify(b64)})`) as Promise<{
      data: string
      width: number
      height: number
      ms: number
    }>
  const decodeImage = async (bytes: ArrayBuffer) => {
    const out = await run(Buffer.from(bytes).toString('base64'))
    return {
      data: new Uint8ClampedArray(Buffer.from(out.data, 'base64')),
      width: out.width,
      height: out.height,
    }
  }
  const stats = new Map<number, { tiles: number; bytes: number }>()
  const planet = archiveDeps(MAPTERHORN_PLANET)
  const archives = new Map<string, ReturnType<typeof archiveDeps>>()
  const getTile = async (tile: { z: number; x: number; y: number }) => {
    let deps = planet
    if (tile.z > 12) {
      const url = regional(tile.z, tile.x, tile.y)
      deps = archives.get(url) ?? archiveDeps(url)
      archives.set(url, deps)
    }
    const data = await deps.getTile(tile)
    if (data) {
      const s = stats.get(tile.z) ?? { tiles: 0, bytes: 0 }
      s.tiles++
      s.bytes += data.byteLength
      stats.set(tile.z, s)
    }
    return data
  }
  const readers = new Map<number, ReturnType<typeof createPointReader>>()
  const readerAt = (zoom: number) => {
    let reader = readers.get(zoom)
    if (!reader) {
      reader = createPointReader({ dem: rawDem(getTile), decodeImage }, zoom)
      readers.set(zoom, reader)
    }
    return reader
  }
  return {
    read: async (lng, lat, zoom) => {
      const reading = await readerAt(zoom)(lng, lat)
      if (reading === 'failed' || reading?.slope === null) throw new Error('A DEM tile failed')
      return reading
    },
    getTile,
    bytes: stats,
    decodeTimed: async (bytes) => (await run(Buffer.from(bytes).toString('base64'))).ms,
    close: () => browser.close(),
  }
}
