import { join } from 'node:path'
import { createDemSource, type DemSourceDeps } from '@ubac/map-engine/dem-source'
import type { DecodedImage, TileId } from '@ubac/map-engine/slope'
import { type CachedArchive, createCachedArchive } from './cached-archive'
import type { Http } from './http'
import { decodeImage } from './image'
import type { SourceInfo } from './manifest'
import { encodePng, readRgbaPng } from './png'

export interface DemImage {
  image: DecodedImage
  /** `planet-overscaled` is the z12 planet tile stretched to z13, where the regional archive has no tile. */
  source: 'regional' | 'planet' | 'planet-overscaled'
}

/** What the build needs from the DEM. */
export interface DemReader {
  /** The decoded tile, or undefined when the DEM really has none. Throws on any failure. */
  get(tile: TileId): Promise<DemImage | undefined>
  /** Reads the tiles into the disk cache, a few at a time, so `get` finds them there. */
  prefetch(tiles: readonly TileId[]): Promise<void>
}

export interface DemReaderOptions {
  cacheDir: string
  http: Http
  /** Decodes a Mapterhorn tile (Terrarium WebP). Tests pass a fake. */
  decode?: (bytes: ArrayBuffer) => Promise<DecodedImage>
  /** Tiles kept decoded; a z13 row of a z8 block is 34, three rows are read at once. */
  keepDecoded?: number
  /** Parallel reads while prefetching. Default: the HTTP concurrency, which is the real limit. */
  prefetchParallel?: number
}

export interface DemReaderHandle extends DemReader {
  /** Every archive this reader used, with the version the server gave. Sorted by name. */
  sources(): SourceInfo[]
}

const nameOf = (url: string) => url.replace(/^.*\//, '').replace(/\.pmtiles$/, '')
const key = (t: TileId) => `${t.z}/${t.x}/${t.y}`

export function createDemReader(options: DemReaderOptions): DemReaderHandle {
  const decode = options.decode ?? decodeImage
  const keep = options.keepDecoded ?? 160
  const archives = new Map<string, CachedArchive>()

  const open: NonNullable<DemSourceDeps['openArchive']> = (url) => {
    let archive = archives.get(url)
    if (!archive) {
      archive = createCachedArchive({
        name: nameOf(url),
        url,
        cacheDir: options.cacheDir,
        http: options.http,
      })
      archives.set(url, archive)
    }
    const a = archive
    return {
      getHeader: () => a.getHeader(),
      getZxy: async (z, x, y, signal) => {
        const data = await a.getZxy(z, x, y, signal)
        return data ? { data } : undefined
      },
    }
  }

  const source = createDemSource({ decodeImage: decode, encodePng, openArchive: open })

  const decoded = new Map<string, DemImage | undefined>()
  async function load(tile: TileId): Promise<DemImage | undefined> {
    const dem = await source.getDemTile(tile)
    if (!dem) return undefined
    const image =
      dem.source === 'planet-overscaled'
        ? readRgbaPng(new Uint8Array(dem.data))
        : await decode(dem.data)
    return { image, source: dem.source === 'regional' ? 'regional' : dem.source }
  }

  return {
    async get(tile) {
      const k = key(tile)
      if (decoded.has(k)) {
        // Move to the end: the map is the LRU order.
        const hit = decoded.get(k)
        decoded.delete(k)
        decoded.set(k, hit)
        return hit
      }
      const got = await load(tile)
      decoded.set(k, got)
      if (decoded.size > keep) decoded.delete(decoded.keys().next().value as string)
      return got
    },

    async prefetch(tiles) {
      const parallel = Math.max(1, options.prefetchParallel ?? 8)
      let next = 0
      const worker = async () => {
        for (let i = next++; i < tiles.length; i = next++) {
          await source.getDemTile(tiles[i] as TileId)
        }
      }
      await Promise.all(Array.from({ length: Math.min(parallel, tiles.length) }, worker))
    },

    sources() {
      return [...archives.values()]
        .map((a) => a.info())
        .filter((i): i is SourceInfo => i !== undefined)
        .sort((a, b) => (a.name < b.name ? -1 : 1))
    },
  }
}

export const cacheDirOf = (dir: string) => join(dir, 'cache')
