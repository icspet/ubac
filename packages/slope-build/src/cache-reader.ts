import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createDemSource } from '@ubac/map-engine/dem-source'
import type { DecodedImage, TileId } from '@ubac/map-engine/slope'
import type { DemImage } from './dem-reader'
import { decodeImage } from './image'
import { encodePng, readRgbaPng } from './png'

/**
 * Reads the DEM tiles a build left in its cache. Only that: it asks the network for nothing and
 * deletes nothing, where `createDemReader` empties a cache whose source has changed. A tile the
 * build never asked for is an error, not an absence.
 */
export function createCacheReader(
  cacheDir: string,
  decode: (bytes: ArrayBuffer) => Promise<DecodedImage> = decodeImage,
) {
  const source = createDemSource({
    decodeImage: decode,
    encodePng,
    openArchive: (url) => {
      const root = join(cacheDir, url.replace(/^.*\//, '').replace(/\.pmtiles$/, ''))
      return {
        getHeader: async () => undefined,
        getZxy: async (z, x, y) => {
          const base = join(root, String(z), String(x), String(y))
          const data = readIfThere(`${base}.tile`)
          if (data) return { data }
          if (readIfThere(`${base}.none`)) return undefined
          throw new Error(`${base} is not in the cache: build the region first`)
        },
      }
    },
  })
  return {
    async get(tile: TileId): Promise<DemImage | undefined> {
      const dem = await source.getDemTile(tile)
      if (!dem) return undefined
      const image =
        dem.source === 'planet-overscaled'
          ? readRgbaPng(new Uint8Array(dem.data))
          : await decode(dem.data)
      return { image, source: dem.source }
    },
  }
}

function readIfThere(path: string): ArrayBuffer | undefined {
  try {
    const bytes = readFileSync(path)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}
