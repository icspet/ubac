export const EARTH_CIRCUMFERENCE_M = 40_075_016.686
const TILE_SIZE = 512

/** Ground gentler than this, in degrees, has no aspect: it would swing with the noise. */
export const ASPECT_MIN_SLOPE = 5

/** The same limit as a gradient, rise over run. */
export const ASPECT_MIN_GRADIENT = Math.tan((ASPECT_MIN_SLOPE * Math.PI) / 180)

/**
 * The compass bearing of a gradient towards `east` and `north`, in degrees clockwise from north,
 * [0, 360).
 */
export function bearingOf(east: number, north: number): number {
  const bearing = (Math.atan2(east, north) * 180) / Math.PI
  // Rounding to Float32 can turn a bearing just west of north into 360.
  const stored = Math.fround(bearing < 0 ? bearing + 360 : bearing)
  return stored < 360 ? stored : 0
}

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
  const stride = width + 2
  const padded = new Float32Array(stride * (height + 2))
  for (let y = -1; y <= height; y++) {
    const row = Math.min(height - 1, Math.max(0, y)) * width
    for (let x = -1; x <= width; x++) {
      padded[(y + 1) * stride + x + 1] = elevation[row + Math.min(width - 1, Math.max(0, x))] ?? 0
    }
  }
  return slopeDegreesPadded(padded, width, height, cellSize)
}

/**
 * Horn slope in degrees for a `width` x `height` area, from a grid with one extra ring of
 * elevations around it, so border cells see their real neighbours: `(width + 2) * (height + 2)`
 * values, row-major.
 *
 * `aspect`, `width * height` long, is filled from the same gradient: the compass bearing the
 * ground falls towards, in degrees clockwise from north, [0, 360). NaN under `ASPECT_MIN_SLOPE`.
 * `downhill`, twice as long, is filled with that gradient, rise over run: east, then north.
 */
export function slopeDegreesPadded(
  padded: Float32Array,
  width: number,
  height: number,
  cellSize: number,
  aspect?: Float32Array,
  downhill?: Float32Array,
): Float32Array {
  const stride = width + 2
  if (padded.length !== stride * (height + 2)) {
    throw new Error(`Padded grid has ${padded.length} values, expected ${stride * (height + 2)}`)
  }
  if (aspect && aspect.length !== width * height) {
    throw new Error(`Aspect output has ${aspect.length} values, expected ${width * height}`)
  }
  const out = new Float32Array(width * height)
  const k = 8 * cellSize
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * stride + x
      const a = padded[i] as number
      const b = padded[i + 1] as number
      const c = padded[i + 2] as number
      const d = padded[i + stride] as number
      const f = padded[i + stride + 2] as number
      const g = padded[i + 2 * stride] as number
      const h = padded[i + 2 * stride + 1] as number
      const j = padded[i + 2 * stride + 2] as number
      const dzdx = (c + 2 * f + j - (a + 2 * d + g)) / k
      const dzdy = (g + 2 * h + j - (a + 2 * b + c)) / k
      const at = y * width + x
      out[at] = (Math.atan(Math.hypot(dzdx, dzdy)) * 180) / Math.PI
      // Rows grow southwards, so downhill is (-dzdx) to the east and (+dzdy) to the north.
      if (downhill) {
        downhill[2 * at] = -dzdx
        downhill[2 * at + 1] = dzdy
      }
      if (!aspect) continue
      aspect[at] = (out[at] as number) >= ASPECT_MIN_SLOPE ? bearingOf(-dzdx, dzdy) : Number.NaN
    }
  }
  return out
}
