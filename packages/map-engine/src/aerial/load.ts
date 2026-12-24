/**
 * What a service's source gets for a tile: the service's own bytes where the country has all of it,
 * a cut image on the border, and nothing, with no request, anywhere else.
 */
import type { TileId } from '../slope/core'
import { coverageOf, tileRings } from './area'
import { type AerialServiceId, aerialService } from './services'

export const AERIAL_PROTOCOL = 'ubac-aerial'
export const AERIAL_TILE_SIZE = 256

/** A request that says nothing about the user: the app's `privateFetch` (FR-003). */
export type FetchPhoto = (url: string, signal: AbortSignal) => Promise<Response>

/** Cuts a tile's image to the rings, given in its pixels. It may take the buffer. */
export type CutPhoto = (
  image: ArrayBuffer,
  rings: number[][],
  signal: AbortSignal,
) => Promise<ImageBitmap>

/** MapLibre draws an empty answer as a clear tile. */
const nothing = () => new ArrayBuffer(0)

export function createAerialLoader({ fetchPhoto, cut }: { fetchPhoto: FetchPhoto; cut: CutPhoto }) {
  return async (url: string, signal: AbortSignal): Promise<ArrayBuffer | ImageBitmap> => {
    const match = /:\/\/(\w+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
    if (!match) throw new Error(`Not an aerial tile: ${url}`)
    const service = aerialService(match[1] as AerialServiceId)
    const tile: TileId = { z: Number(match[2]), x: Number(match[3]), y: Number(match[4]) }
    const coverage = coverageOf(service.area, tile)
    if (coverage === 'outside') return nothing()
    const from = service.url(tile)
    const response = await fetchPhoto(from, signal)
    // With the status, MapLibre enlarges the tile above for a 404 and reports no failure.
    if (!response.ok) {
      throw Object.assign(new Error(`Cannot load ${from}: HTTP ${response.status}`), {
        status: response.status,
      })
    }
    const image = await response.arrayBuffer()
    if (coverage === 'inside') return image
    return cut(image, tileRings(service.area, tile, AERIAL_TILE_SIZE), signal)
  }
}
