/**
 * What a service's source gets for a tile: the service's own bytes where the country has all of it,
 * a cut image on the border, and nothing, with no request, anywhere else. The level just above the
 * photo is made from the photo's own four tiles, in place of the service's satellite image.
 */
import type { TileId } from '../slope/core'
import { coverageOf, tileRings } from './area'
import { type AerialService, type AerialServiceId, aerialService } from './services'

export const AERIAL_PROTOCOL = 'ubac-aerial'
/** The pixels on a side of the image the services give. */
export const AERIAL_IMAGE_SIZE = 256

/** A request that says nothing about the user: the app's `privateFetch` (FR-003). */
export type FetchPhoto = (url: string, signal: AbortSignal) => Promise<Response>

/** An image and the square of the tile it fills, in the tile's pixels. */
export interface PlacedImage {
  image: ArrayBuffer
  x: number
  y: number
  size: number
}

/**
 * Draws a tile from its images, cut to the rings, given in its pixels. With no rings it is whole.
 * It may take the buffers.
 */
export type DrawPhoto = (
  images: PlacedImage[],
  rings: number[][],
  signal: AbortSignal,
) => Promise<ImageBitmap>

/** MapLibre draws an empty answer as a clear tile. */
const nothing = () => new ArrayBuffer(0)

/** The four tiles of the next level under a tile. */
const childrenOf = ({ z, x, y }: TileId): TileId[] =>
  [0, 1, 2, 3].map((i) => ({ z: z + 1, x: 2 * x + (i % 2), y: 2 * y + (i >> 1) }))

export function createAerialLoader({
  fetchPhoto,
  draw,
}: {
  fetchPhoto: FetchPhoto
  draw: DrawPhoto
}) {
  async function imageOf(from: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const response = await fetchPhoto(from, signal)
    // With the status, MapLibre enlarges the tile above for a 404 and reports no failure.
    if (!response.ok) {
      throw Object.assign(new Error(`Cannot load ${from}: HTTP ${response.status}`), {
        status: response.status,
      })
    }
    return response.arrayBuffer()
  }

  /** The photo of each child, in its quarter of the tile. The first failure stops the others. */
  async function imagesOf(service: AerialService, children: TileId[], signal: AbortSignal) {
    const size = AERIAL_IMAGE_SIZE / 2
    const stop = new AbortController()
    const either = AbortSignal.any([signal, stop.signal])
    let missing: unknown
    const images = await Promise.all(
      children.map(async (child): Promise<PlacedImage | undefined> => {
        try {
          const image = await imageOf(service.url(child), either)
          return { image, x: (child.x % 2) * size, y: (child.y % 2) * size, size }
        } catch (error) {
          // A 404 is silent, so it waits: another child may have a failure to report.
          if ((error as { status?: number }).status === 404) missing ??= error
          else {
            stop.abort()
            throw error
          }
        }
      }),
    )
    if (missing) throw missing
    return images.filter((image) => image !== undefined)
  }

  return async (url: string, signal: AbortSignal): Promise<ArrayBuffer | ImageBitmap> => {
    const match = /:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
    if (!match) throw new Error(`Not an aerial tile: ${url}`)
    const service = aerialService(match[1] as AerialServiceId)
    const tile: TileId = { z: Number(match[2]), x: Number(match[3]), y: Number(match[4]) }
    const coverage = coverageOf(service.area, tile)
    if (coverage === 'outside') return nothing()
    const rings = coverage === 'border' ? tileRings(service.area, tile, AERIAL_IMAGE_SIZE) : []
    if (tile.z === service.photoFrom - 1) {
      const children = childrenOf(tile).filter((c) => coverageOf(service.area, c) !== 'outside')
      return draw(await imagesOf(service, children, signal), rings, signal)
    }
    const image = await imageOf(service.url(tile), signal)
    if (coverage === 'inside') return image
    return draw([{ image, x: 0, y: 0, size: AERIAL_IMAGE_SIZE }], rings, signal)
  }
}
