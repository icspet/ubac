/** What the winter source gets for a tile: its picture, or nothing where there is none to draw. */
import type { ClassSource } from '../slope/class-source'
import { neighbourTile, type TileId } from '../slope/core'
import { baseWindow, neighbourOffset } from '../slope/interpolate'
import { neighboursOfTile } from '../slope/paint'
import type { Side, WinterJob } from '../slope/paint-worker'
import { SLOPE_BASE_ZOOM } from '../slope/zooms'
import type { Hole } from '../unknown/ground'
import type { ForestSource } from './forest-source'

const SIDES: readonly Side[] = ['north', 'south', 'west', 'east']

export interface WinterReads {
  /** The slope archives: what is drawn lies in their region, and far out the rock is theirs. */
  classes: Pick<ClassSource, 'hasClassTile' | 'getClassTile'>
  /** The parts of a tile under z13 with no data, which its coarse tiles do not show. */
  holes: (tile: TileId, signal: AbortSignal) => Promise<Hole[]>
  /** The forest archives: nothing is drawn where they have no tile. */
  forest: Pick<ForestSource, 'read'>
  /** The elevation image of a tile, or null where there is none. */
  relief: (tile: TileId, signal: AbortSignal) => Promise<{ data: ArrayBuffer } | null>
  draw: (job: WinterJob, signal: AbortSignal) => Promise<ArrayBuffer>
}

/**
 * How many winter tiles are read at once on the page (#172). One holds up to eleven elevation
 * pictures, of up to 1 MB each, and a screen asks for some twenty together.
 */
export const WINTER_TILES_AT_ONCE = 6

/**
 * At most `limit` pieces of work at a time, started in the order asked for. One that is aborted
 * while it waits leaves at once.
 */
function inTurns(limit: number) {
  const waiting: (() => void)[] = []
  let going = 0
  return async <T>(signal: AbortSignal, work: () => Promise<T>): Promise<T> => {
    signal.throwIfAborted()
    if (going < limit) going++
    else {
      // The place of one that ends is handed over, so the count does not change.
      await new Promise<void>((resolve, reject) => {
        const leave = () => {
          waiting.splice(waiting.indexOf(go), 1)
          reject(signal.reason)
        }
        const go = () => {
          signal.removeEventListener('abort', leave)
          resolve()
        }
        waiting.push(go)
        signal.addEventListener('abort', leave, { once: true })
      })
    }
    try {
      return await work()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else going--
    }
  }
}

export function createWinterLoader({ classes, holes, forest, relief, draw }: WinterReads) {
  /** What the archives say of a tile: nothing outside the region. */
  const region = async (
    tile: TileId,
    signal: AbortSignal,
  ): Promise<{ classes?: ArrayBuffer; holes?: Hole[] } | undefined> => {
    if (tile.z >= SLOPE_BASE_ZOOM) {
      return (await classes.hasClassTile(tile, signal)) === 'data' ? {} : undefined
    }
    const read = await classes.getClassTile(tile, signal)
    if (read.coverage !== 'data' || !read.data.byteLength) return undefined
    // A copy: the bytes are moved to the worker, and others may hold the same read.
    return { classes: read.data.slice(0), holes: await holes(tile, signal) }
  }

  /**
   * The z13 relief that the slope of a tile over z13 comes from, or nothing where there is none.
   */
  const baseOf = async (
    tile: TileId,
    signal: AbortSignal,
  ): Promise<WinterJob['base'] | undefined> => {
    const over = baseWindow(tile).tile
    const around: NonNullable<WinterJob['base']>['around'] = {}
    const [centre] = await Promise.all([
      relief(over, signal),
      ...neighboursOfTile(tile).map(async (name) => {
        const next = neighbourTile(over, ...neighbourOffset(name))
        const image = next && (await relief(next, signal))
        if (image) around[name] = image.data
      }),
    ])
    return centre ? { tile: over, centre: centre.data, around } : undefined
  }

  const load = async (url: string, signal: AbortSignal): Promise<ArrayBuffer> => {
    const match = /:\/\/(\d+)\/(\d+)\/(\d+)$/.exec(url)
    if (!match) throw new Error(`Not a winter tile: ${url}`)
    const tile: TileId = { z: Number(match[1]), x: Number(match[2]), y: Number(match[3]) }
    // MapLibre draws an empty answer as a clear tile: the relief shows, and nothing is white.
    const nothing = new ArrayBuffer(0)
    /** The relief of the tile and what the slope of it needs, or nothing outside the region. */
    const ground = async (signal: AbortSignal) => {
      const covered = await region(tile, signal)
      if (!covered) return undefined
      const sides: WinterJob['sides'] = {}
      const finer = tile.z > SLOPE_BASE_ZOOM
      const [centre, base] = await Promise.all([
        relief(tile, signal),
        finer ? baseOf(tile, signal) : undefined,
        ...SIDES.map(async (side) => {
          const next = neighbourTile(tile, ...neighbourOffset(side))
          const image = next && (await relief(next, signal))
          if (image) sides[side] = image.data
        }),
      ])
      return { covered, finer, centre, base, sides }
    }
    // The forest goes alongside, not before: a tile keeps its turn for no longer than it must.
    // With no forest, or one that cannot be read, the tile is not drawn and its relief reads stop,
    // so that they are over when its turn is.
    const enough = new AbortController()
    const [forested, grounded] = await Promise.allSettled([
      forest.read(tile, signal).then(
        (wood) => {
          if (!wood) enough.abort()
          return wood
        },
        (error: unknown) => {
          enough.abort()
          throw error
        },
      ),
      ground(AbortSignal.any([signal, enough.signal])).catch((error: unknown) => {
        // One read that fails stops the others.
        enough.abort()
        throw error
      }),
    ])
    if (forested.status === 'rejected') throw forested.reason
    const wood = forested.value
    if (!wood) return nothing
    if (grounded.status === 'rejected') throw grounded.reason
    const read = grounded.value
    if (!read) return nothing
    const { covered, finer, centre, base, sides } = read
    // Without the z13 relief the slope is not known, and no snow is drawn over it.
    if (!centre || (finer && !base)) return nothing
    return draw(
      {
        winter: tile,
        centre: centre.data,
        sides,
        base: base || undefined,
        forest: wood,
        ...covered,
      },
      signal,
    )
  }

  /** Each keeps its place until its picture is back. Those that wait have read nothing. */
  const inTurn = inTurns(WINTER_TILES_AT_ONCE)
  return (url: string, signal: AbortSignal) => inTurn(signal, () => load(url, signal))
}
