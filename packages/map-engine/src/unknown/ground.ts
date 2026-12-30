/**
 * The ground in view with no terrain data (spec 021), as tiles. Decided at z13 at every zoom: a
 * coarser tile of an archive exists when any of its children does, so its missing part is clear
 * and would read as gentle ground.
 */
import type { GeoJSONSourceSpecification } from 'maplibre-gl'
import type { TileId } from '../slope/core'
import { SLOPE_BASE_ZOOM, SLOPE_PYRAMID_ZOOM } from '../slope/zooms'

/** Whether the archives have a tile of the pyramid, read from their indexes. */
export type HasTile = (tile: TileId, signal: AbortSignal) => Promise<boolean>

export interface Ground {
  /** No data. */
  missing: TileId[]
  /** The index could not be read: not known, and never taken as covered. */
  unread: TileId[]
}

/** Longest run of lookups before the main thread is given back (constitution V: under 4 ms). */
const SLICE_MS = 2

/** Tiles of a view looked into at once: few, so that the first ones, the nearest, are soon known. */
const LANES = 4

/** Not a timer: browsers hold those back 4 ms, twice what a slice works. */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })

const name = ({ z, x, y }: TileId) => `${z}/${x}/${y}`

/** The tile `levels` zooms over one. */
const over = ({ z, x, y }: TileId, levels: number): TileId => ({
  z: z - levels,
  x: x >> levels,
  y: y >> levels,
})

const childrenOf = ({ z, x, y }: TileId): TileId[] =>
  [0, 1, 2, 3].map((i) => ({ z: z + 1, x: x * 2 + (i % 2), y: y * 2 + (i >> 1) }))

interface Timing {
  now?: () => number
  pause?: () => Promise<void>
}

/**
 * Goes down the pyramid from the tiles given to z13. A tile that is not there has none of its
 * children, and four that are all missing are their parent. What has been read is remembered, as
 * an archive does not change while the page is open. Rejects only when `signal` aborts.
 */
export function createGapFinder(
  has: HasTile,
  { now = () => performance.now(), pause = nextTask }: Timing = {},
) {
  /** What is missing within a tile, for those read whole. */
  const known = new Map<string, TileId[]>()
  // Not reset by a call: several may be under way, and they share the slice.
  let since = 0
  let resting: Promise<void> | undefined

  const breathe = async () => {
    while (now() - since >= SLICE_MS) {
      resting ??= pause().then(() => {
        resting = undefined
        since = now()
      })
      await resting
    }
  }

  async function within(tile: TileId, found: Ground, signal: AbortSignal): Promise<TileId[]> {
    signal.throwIfAborted()
    const key = name(tile)
    const held = known.get(key)
    if (held) return held
    const unread = found.unread.length
    let missing: TileId[] = []
    // Under the pyramid the archives hold nothing by design: only its children can be asked.
    if (tile.z >= SLOPE_PYRAMID_ZOOM) {
      await breathe()
      try {
        if (!(await has(tile, signal))) missing = [tile]
      } catch {
        signal.throwIfAborted()
        found.unread.push(tile)
        return []
      }
    }
    if (missing.length === 0 && tile.z < SLOPE_BASE_ZOOM) {
      // One after another, so that the lookups under way stay few.
      const children = childrenOf(tile)
      for (const child of children) missing.push(...(await within(child, found, signal)))
      if (children.every((child) => missing.some((m) => name(m) === name(child)))) missing = [tile]
    }
    signal.throwIfAborted()
    if (found.unread.length === unread) known.set(key, missing)
    return missing
  }

  /** `onPart` is given what is known so far each time more is found. */
  return async function find(
    tiles: readonly TileId[],
    signal: AbortSignal,
    onPart?: (found: Ground) => void,
  ): Promise<Ground> {
    signal.throwIfAborted()
    const found: Ground = { missing: [], unread: [] }
    const roots = outermost(
      tiles.map((tile) => (tile.z > SLOPE_BASE_ZOOM ? over(tile, tile.z - SLOPE_BASE_ZOOM) : tile)),
    )
    const next = roots.values()
    const lane = async () => {
      for (const tile of next) {
        const unread = found.unread.length
        const gaps = await within(tile, found, signal)
        found.missing.push(...gaps)
        if (gaps.length > 0 || found.unread.length > unread) onPart?.(found)
      }
    }
    await Promise.all(Array.from({ length: LANES }, lane))
    return found
  }
}

export type GapFinder = ReturnType<typeof createGapFinder>

/** The tiles that lie within no other of them, each once: two washes never add up. */
export function outermost(tiles: readonly TileId[]): TileId[] {
  const all = new Map(tiles.map((tile) => [name(tile), tile]))
  return [...all.values()].filter((tile) => {
    for (let levels = 1; levels <= tile.z; levels++) {
      if (all.has(name(over(tile, levels)))) return false
    }
    return true
  })
}

/** How much of what is on the screen has no data. */
export type Gaps = 'none' | 'part' | 'all'

/**
 * `covering` are the tiles of the view and `onScreen` whether any of a tile shows: a tile reaches
 * past the screen, and what is said is of what is seen.
 */
export function gapsInSight(
  covering: readonly TileId[],
  missing: readonly TileId[],
  onScreen: (tile: TileId) => boolean,
): Gaps {
  const seen = outermost(missing).filter(onScreen)
  if (seen.length === 0) return 'none'
  const gone = new Set(seen.map(name))
  /** Whether nothing of a tile that shows has data. */
  const bare = (tile: TileId): boolean => {
    if (!onScreen(tile)) return true
    for (let levels = 0; levels <= tile.z; levels++) {
      if (gone.has(name(over(tile, levels)))) return true
    }
    const holds = seen.some((m) => m.z > tile.z && name(over(m, m.z - tile.z)) === name(tile))
    return holds && childrenOf(tile).every(bare)
  }
  return covering.every(bare) ? 'all' : 'part'
}

/** The squares of the tiles, for a GeoJSON source. */
export function rectangles(tiles: readonly TileId[]) {
  return {
    type: 'FeatureCollection' as const,
    features: tiles.map(({ z, x, y }) => {
      const n = 2 ** z
      const lng = (column: number) => (column / n) * 360 - 180
      const lat = (row: number) =>
        (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / n))) * 180) / Math.PI
      const [west, east, north, south] = [lng(x), lng(x + 1), lat(y), lat(y + 1)]
      return {
        type: 'Feature' as const,
        properties: {},
        geometry: {
          type: 'Polygon' as const,
          coordinates: [
            [
              [west, north],
              [west, south],
              [east, south],
              [east, north],
              [west, north],
            ],
          ],
        },
      }
    }),
  } satisfies GeoJSONSourceSpecification['data']
}

/** A square of a tile with no data, as parts of its side: from 0 to 1. */
export interface Hole {
  x: number
  y: number
  side: number
}

/**
 * The parts of a tile that have no data, for what paints it from a coarse tile of an archive, which
 * is clear there as over gentle ground. Rejects where that cannot be told.
 */
export async function holesOf(find: GapFinder, tile: TileId, signal: AbortSignal): Promise<Hole[]> {
  const { missing, unread } = await find([tile], signal)
  if (unread.length > 0) {
    throw new Error(`Cannot tell where tile ${name(tile)} has data: an index could not be read`)
  }
  return missing.map((gap) => {
    const side = 1 / 2 ** (gap.z - tile.z)
    return { x: gap.x * side - tile.x, y: gap.y * side - tile.y, side }
  })
}

/** Whether the point `u`, `v` of a tile, as parts of its side, is in one of its holes. */
export const inHole = (holes: readonly Hole[], u: number, v: number): boolean =>
  holes.some(({ x, y, side }) => u >= x && u < x + side && v >= y && v < y + side)
