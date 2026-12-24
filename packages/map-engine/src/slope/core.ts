/** The edge of the map (Web Mercator), in degrees. */
export const MAX_LATITUDE = 85.0511

export interface TileId {
  z: number
  x: number
  y: number
}

export interface DecodedImage {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** Latitude of the middle of a Web Mercator tile row, clamped so cos(lat) never reaches 0. */
export function tileCentreLatitude(z: number, y: number): number {
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / 2 ** z
  const lat = (Math.atan(Math.sinh(n)) * 180) / Math.PI
  return Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat))
}

/** The tile next to `tile` by (dx, dy). Wraps around the antimeridian; none past the poles. */
export function neighbourTile(tile: TileId, dx: number, dy: number): TileId | undefined {
  const n = 2 ** tile.z
  const y = tile.y + dy
  if (y < 0 || y >= n) return undefined
  return { z: tile.z, x: (tile.x + dx + n) % n, y }
}
