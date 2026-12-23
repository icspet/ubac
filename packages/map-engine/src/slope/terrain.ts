import type { DecodedImage } from './core'
import { NEIGHBOUR_OFFSETS, padElevation } from './pad'
import { slopeDegreesPadded } from './slope'
import { decodeTerrariumTile } from './terrarium'

/** The four side neighbours of a DEM tile. */
export interface SideImages {
  north?: DecodedImage | undefined
  south?: DecodedImage | undefined
  west?: DecodedImage | undefined
  east?: DecodedImage | undefined
}

/** Per pixel values of a tile, row-major, `size * size` each. */
export interface TileTerrain {
  size: number
  /** Metres above sea level. */
  elevation: Float32Array
  /** Horn slope in degrees. */
  slope: Float32Array
  /** Bearing the ground falls towards, in degrees. NaN where the slope is too gentle for one. */
  aspect: Float32Array
  /**
   * Sides whose neighbour was not given. The pixels along them repeat the edge in its place, so
   * their slope and aspect are not known yet: compute the tile again when the neighbour arrives.
   */
  pendingEdges: { north: boolean; south: boolean; west: boolean; east: boolean }
}

/**
 * Elevation, slope and aspect of a Terrarium DEM tile. As in the class tiles and the point
 * readout, only the side neighbours are read and each corner of the ring comes from one of them,
 * so the three agree on every pixel. A neighbour of another size counts as missing.
 */
export function tileTerrain(
  centre: DecodedImage,
  sides: SideImages,
  cellSize: number,
): TileTerrain {
  const { width: size, height } = centre
  if (size !== height) throw new Error(`Tile is ${size}x${height}, expected a square`)
  const fits = (image: DecodedImage | undefined) =>
    image?.width === size && image.height === size ? image.data : undefined
  const north = fits(sides.north)
  const south = fits(sides.south)
  const west = fits(sides.west)
  const east = fits(sides.east)
  const elevation = decodeTerrariumTile(centre.data)
  const padded = padElevation(
    elevation,
    size,
    NEIGHBOUR_OFFSETS.map(([dx, dy]) => {
      if (dy === 0) return dx < 0 ? west : east
      if (dx === 0) return dy < 0 ? north : south
      return undefined
    }),
  )
  const aspect = new Float32Array(size * size)
  return {
    size,
    elevation,
    slope: slopeDegreesPadded(padded, size, size, cellSize, aspect),
    aspect,
    pendingEdges: { north: !north, south: !south, west: !west, east: !east },
  }
}

/** Whether a pixel is on an edge still waiting for its neighbour. */
export function isPendingPixel({ size, pendingEdges }: TileTerrain, x: number, y: number): boolean {
  return (
    (pendingEdges.north && y === 0) ||
    (pendingEdges.south && y === size - 1) ||
    (pendingEdges.west && x === 0) ||
    (pendingEdges.east && x === size - 1)
  )
}
