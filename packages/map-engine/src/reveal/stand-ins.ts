import type { SharedTiles, TileResponse } from '../shared-tiles'

/**
 * The tiles the map was given with less detail than there is, because the finest data could not be
 * read. The map holds them as loaded, so nothing else tells that they are to be asked for again.
 */
const standing = new Map<string, SharedTiles>()
const listeners = new Set<() => void>()

const standsIn = ({ coarse, keep }: TileResponse) => coarse === true && keep === false

/** Call it with each tile on its way to the map. */
export function noteStandIn(url: string, tile: TileResponse, load: SharedTiles): void {
  if (!standsIn(tile)) return void standing.delete(url)
  standing.set(url, load)
  for (const listener of listeners) listener()
}

export const isStandIn = (url: string) => standing.has(url)

/** Returns a function that unsubscribes. */
export function onStandIn(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Whether the finest data can be read now. What is read is kept for the map, which asks for the tile
 * only then: one that failed altogether would take away what is drawn.
 */
export async function readsWhole(url: string): Promise<boolean> {
  try {
    const tile = await standing.get(url)?.(url, new AbortController().signal)
    return tile !== undefined && !standsIn(tile)
  } catch {
    return false
  }
}
