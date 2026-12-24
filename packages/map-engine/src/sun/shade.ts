/**
 * Sun or shade on a grid of heights, with the shadows the terrain casts. Pure, so it runs in the
 * sun worker and in tests. The curve of the earth is left out: about 30 m at 20 km.
 */

/** How far towards the sun the terrain counts (spec 016, FR-001). */
export const SHADE_REACH_M = 20_000
/** Ground that is not known may be this high, no more: the top of the Alps is 4,806 m. */
const HIGHEST_M = 4_810
/** Under any ground: a ray that has met no terrain yet. */
const LOWEST_M = -10_000

export const UNKNOWN = 0
export const SHADE = 1
export const SUN = 2

export interface HeightGrid {
  /** Metres, by rows from the north. NaN where the height is not known. */
  heights: Float32Array
  width: number
  height: number
  /** Metres from one cell to the next. */
  cellM: number
}

/**
 * One pass over the grid, from the side of the sun. Parallel rays, one cell apart, carry down the
 * height of the shadow under them, and each cell reads the two rays beside it.
 *
 * What lies outside the grid is not counted, so the caller gives `SHADE_REACH_M` more towards the
 * sun than it shows. Unknown ground inside it leaves a cell `UNKNOWN` when it could be high enough
 * to shade it: a gap in the data never reads as sun (FR-005).
 */
export function shadeGrid(
  { heights, width, height, cellM }: HeightGrid,
  sun: { altitude: number; azimuth: number },
): Uint8Array {
  if (heights.length !== width * height) {
    throw new Error(`The grid has ${heights.length} heights, expected ${width * height}`)
  }
  const out = new Uint8Array(heights.length)
  if (sun.altitude <= 0) {
    for (let i = 0; i < out.length; i++) out[i] = Number.isNaN(heights[i]) ? UNKNOWN : SHADE
    return out
  }
  const east = Math.sin((sun.azimuth * Math.PI) / 180)
  const south = -Math.cos((sun.azimuth * Math.PI) / 180)
  // Lines across the way to the sun, one after another, starting with the nearest to it.
  const byRows = Math.abs(south) >= Math.abs(east)
  const [along, across] = byRows ? [south, east] : [east, south]
  const [lines, cells] = byRows ? [height, width] : [width, height]
  const [lineStep, cellStep] = byRows ? [width, 1] : [1, width]
  const first = along > 0 ? (lines - 1) * lineStep : 0
  const next = along > 0 ? -lineStep : lineStep
  /** Cells sideways and metres down the shadow goes from one line to the next. */
  const slant = across / Math.abs(along)
  const stepM = cellM * Math.hypot(1, slant)
  const drop = stepM * Math.tan((sun.altitude * Math.PI) / 180)

  // A ray keeps its number down the grid: at line k, ray r is over cell r - slant * k - offset.
  const drift = slant * (lines - 1)
  const offset = Math.max(0, Math.ceil(-drift)) + 1
  const rays = cells + Math.ceil(Math.abs(drift)) + 3
  const shadow = new Float32Array(rays).fill(LOWEST_M)
  /** Metres since the ray was last over unknown ground. */
  const gap = new Float32Array(rays).fill(Number.POSITIVE_INFINITY)
  /** Past this, not even the highest ground would shade the sea. */
  const gapEnds = Math.min(SHADE_REACH_M, (HIGHEST_M / drop) * stepM)
  const perMetre = drop / stepM

  for (let k = 0; k < lines; k++) {
    const line = first + k * next
    const start = slant * k + offset
    const whole = Math.floor(start)
    const part = start - whole
    for (let c = 0; c < cells; c++) {
      const i = line + c * cellStep
      const h = heights[i] as number
      if (Number.isNaN(h)) continue
      const r = whole + c
      const a = shadow[r] as number
      const under = a + ((shadow[r + 1] as number) - a) * part - drop
      if (under > h) {
        out[i] = SHADE
        continue
      }
      const since = Math.min(gap[r] as number, gap[r + 1] as number) + stepM
      out[i] = since <= gapEnds && HIGHEST_M - since * perMetre > h ? UNKNOWN : SUN
    }
    // Ray r is over cell r - start: between cell c, at `1 - part` of the way back, and the next.
    for (let c = -1; c < cells; c++) {
      const r = whole + c + 1
      const west = Math.max(c, 0)
      const right = c + 1 < cells ? c + 1 : cells - 1
      const a = heights[line + west * cellStep] as number
      const ground = a + ((heights[line + right * cellStep] as number) - a) * (1 - part)
      const lowered = (shadow[r] as number) - drop
      if (Number.isNaN(ground)) {
        shadow[r] = lowered
        gap[r] = 0
      } else {
        shadow[r] = Math.max(ground, lowered)
        gap[r] = (gap[r] as number) + stepM
      }
    }
  }
  return out
}
