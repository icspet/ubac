import {
  type DecodedImage,
  decodeTerrariumTile,
  metersPerPixel,
  NEIGHBOUR_OFFSETS,
  padElevation,
  slopeClass,
  slopeDegreesPadded,
  type TileId,
  tileCentreLatitude,
} from '@ubac/map-engine/slope'

const CLASS_INDEX = { 30: 1, 35: 2, 40: 3, 45: 4 } as const

/** The four side neighbours of a tile. A missing one makes the border repeat the edge pixel. */
export interface SideNeighbours {
  north?: DecodedImage | undefined
  south?: DecodedImage | undefined
  west?: DecodedImage | undefined
  east?: DecodedImage | undefined
}

/** Class index of a slope: 0 under 30 degrees, then 1 to 4 for the classes 30, 35, 40 and 45. */
export function classIndex(degrees: number): number {
  const cls = slopeClass(degrees)
  return cls === null ? 0 : CLASS_INDEX[cls]
}

/** Ground size of one pixel at the middle of the tile, as the point reader computes it. */
export function tileCellSize(tile: TileId): number {
  return metersPerPixel(tileCentreLatitude(tile.z, tile.y), tile.z)
}

/**
 * Class index per pixel (row-major, `size * size`) for a Terrarium DEM tile. Uses the same
 * `padElevation`, `slopeDegreesPadded` and `slopeClass` as the client, so a pixel gets the class
 * the point reader gives it. The 4 diagonal neighbours are not read: `padElevation` fills each
 * corner pixel of the ring from the side neighbour next to it. A neighbour of another size is
 * not a tile of this grid and counts as missing.
 */
export function classTile(
  centre: DecodedImage,
  sides: SideNeighbours,
  cellSize: number,
): Uint8Array {
  const { width, height } = centre
  if (width !== height) throw new Error(`Tile is ${width}x${height}, expected a square`)
  const pixels = (image: DecodedImage | undefined) =>
    image?.width === width && image.height === height ? image.data : undefined
  const bySide: Record<string, Uint8ClampedArray | undefined> = {
    '0,-1': pixels(sides.north),
    '0,1': pixels(sides.south),
    '-1,0': pixels(sides.west),
    '1,0': pixels(sides.east),
  }
  const padded = padElevation(
    decodeTerrariumTile(centre.data),
    width,
    NEIGHBOUR_OFFSETS.map(([dx, dy]) => bySide[`${dx},${dy}`]),
  )
  const slope = slopeDegreesPadded(padded, width, height, cellSize)
  const out = new Uint8Array(slope.length)
  for (let i = 0; i < slope.length; i++) out[i] = classIndex(slope[i] as number)
  return out
}
