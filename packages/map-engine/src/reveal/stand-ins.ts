import type { SharedTiles, TileResponse } from '../shared-tiles'

/**
 * The tiles the map was given with less detail than there is, because the finest data could not be
 * read. The map holds them as loaded, so nothing else tells that they are to be asked for again.
 * They stay here once read: two sources draw the same tile, and each has to be told.
 */
const standing = new Map<string, { load: SharedTiles; time: number }>()
/** For each tile of the map, the last stand-in of its address that it has been drawn again after. */
const drawn = new WeakMap<object, number>()
let time = 0

const standsIn = ({ coarse, keep }: TileResponse) => coarse === true && keep === false

/** Call it with each tile on its way to the map. */
export function noteStandIn(url: string, tile: TileResponse, load: SharedTiles): void {
  if (standsIn(tile)) standing.set(url, { load, time: ++time })
}

/** Whether this tile of the map, of that address, may show less detail than there is. */
export function isStandIn(url: string, tile: object): boolean {
  const last = standing.get(url)
  return last !== undefined && drawn.get(tile) !== last.time
}

/** Call it just before this tile of the map is drawn again. */
export function drawnAgain(url: string, tile: object): void {
  const last = standing.get(url)
  if (last) drawn.set(tile, last.time)
}

/**
 * Whether the finest data can be read now. What is read is kept for the map, which asks for the tile
 * only then: one that failed altogether would take away what is drawn.
 */
export async function readsWhole(url: string, signal: AbortSignal): Promise<boolean> {
  const last = standing.get(url)
  if (!last) return false
  try {
    return !standsIn(await last.load(url, signal))
  } catch {
    return false
  }
}
