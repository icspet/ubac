import type { TileId } from '../slope/core'
import type { ElevationGrid, SideGrids } from '../slope/point'

/** The drawn winter map of one tile (spec 019), from its own relief and that of its sides. */
export function paintWinter(_tile: TileId, centre: ElevationGrid, _sides: SideGrids) {
  return new Uint8ClampedArray(centre.size * centre.size * 4)
}
