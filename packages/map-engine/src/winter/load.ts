/** What the winter source gets for a tile: its picture, or nothing where there is none to draw. */
import { neighbourTile, type TileId } from '../slope/core'
import { neighbourOffset } from '../slope/interpolate'
import type { Side, WinterJob } from '../slope/paint-worker'

const SIDES: readonly Side[] = ['north', 'south', 'west', 'east']

export interface WinterReads {
  /** Whether the tile is in the region that is drawn. */
  covered: (tile: TileId, signal: AbortSignal) => Promise<boolean>
  /** The elevation image of a tile, or null where there is none. */
  relief: (tile: TileId, signal: AbortSignal) => Promise<{ data: ArrayBuffer } | null>
  draw: (job: WinterJob, signal: AbortSignal) => Promise<ArrayBuffer>
}

export function createWinterLoader({ covered, relief, draw }: WinterReads) {
  return async (url: string, signal: AbortSignal): Promise<ArrayBuffer> => {
    const match = /:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
    if (!match) throw new Error(`Not a winter tile: ${url}`)
    const tile: TileId = { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) }
    // MapLibre draws an empty answer as a clear tile: the relief shows, and nothing is white.
    const nothing = new ArrayBuffer(0)
    if (!(await covered(tile, signal))) return nothing
    const sides: WinterJob['sides'] = {}
    const [centre] = await Promise.all([
      relief(tile, signal),
      ...SIDES.map(async (side) => {
        const next = neighbourTile(tile, ...neighbourOffset(side))
        const image = next && (await relief(next, signal))
        if (image) sides[side] = image.data
      }),
    ])
    return centre ? draw({ winter: tile, centre: centre.data, sides }, signal) : nothing
  }
}
