const EARTH_CIRCUMFERENCE_M = 40075016.686
const TILE_SIZE = 512

/** Ground size of one 512 px Web Mercator pixel, in metres, at a latitude and zoom. */
export function metersPerPixel(latitudeDeg: number, zoom: number): number {
  return (EARTH_CIRCUMFERENCE_M * Math.cos((latitudeDeg * Math.PI) / 180)) / (2 ** zoom * TILE_SIZE)
}

/**
 * Horn slope in degrees for every cell of a row-major elevation grid (metres).
 * Cells on the border repeat the edge pixel. `cellSize` is metres per pixel.
 */
export function slopeDegrees(
  elevation: Float32Array,
  width: number,
  height: number,
  cellSize: number,
): Float32Array {
  if (elevation.length !== width * height) {
    throw new Error(`Elevation has ${elevation.length} values, expected ${width * height}`)
  }
  const out = new Float32Array(elevation.length)
  const at = (x: number, y: number) =>
    elevation[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))] ??
    0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = at(x - 1, y - 1)
      const b = at(x, y - 1)
      const c = at(x + 1, y - 1)
      const d = at(x - 1, y)
      const f = at(x + 1, y)
      const g = at(x - 1, y + 1)
      const h = at(x, y + 1)
      const i = at(x + 1, y + 1)
      const dzdx = (c + 2 * f + i - (a + 2 * d + g)) / (8 * cellSize)
      const dzdy = (g + 2 * h + i - (a + 2 * b + c)) / (8 * cellSize)
      out[y * width + x] = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI
    }
  }
  return out
}
