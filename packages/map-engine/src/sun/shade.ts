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

export interface Sun {
  altitude: number
  azimuth: number
}

export interface HeightGrid {
  /** Metres, by rows from the north. NaN where the height is not known. */
  heights: Float32Array
  width: number
  height: number
  /** Metres from one cell to the next. */
  cellM: number
}

/**
 * The height of the shadow that reaches a place outside the grid, in its cells, fractional. NaN
 * where the ground towards the sun is not known.
 */
export type Incoming = (x: number, y: number) => number

/**
 * One pass over the grid, from the side of the sun. Parallel rays, one cell apart, carry down the
 * height of the shadow under them, and each cell reads the two rays beside it.
 *
 * What lies outside the grid only counts through `incoming`: see `shadeWithin`. Unknown ground
 * leaves a cell `UNKNOWN` when it could be high enough to shade it: a gap in the data never reads
 * as sun (FR-005).
 */
export function shadeGrid(
  { heights, width, height, cellM }: HeightGrid,
  sun: Sun,
  incoming?: Incoming,
  /**
   * Filled with the height of the shadow over each cell, its own ground included. NaN where ground
   * that is not known could cast a higher one, in the shade too: what comes after would lose it.
   */
  field?: Float32Array,
): Uint8Array {
  if (heights.length !== width * height) {
    throw new Error(`The grid has ${heights.length} heights, expected ${width * height}`)
  }
  // Every comparison with it would be false, and all the ground would read as sun.
  if (!Number.isFinite(sun.altitude) || !Number.isFinite(sun.azimuth)) {
    throw new Error(`No such place for the sun: ${sun.altitude}, ${sun.azimuth}`)
  }
  const out = new Uint8Array(heights.length)
  if (sun.altitude <= 0) {
    field?.fill(Number.POSITIVE_INFINITY)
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

  /** Gives ray r the shadow that comes from outside, at cell `at` of line k. */
  const enter = (r: number, at: number, k: number) => {
    if (!incoming) return
    const line = along > 0 ? lines - 1 - k : k
    const from = byRows ? incoming(at, line) : incoming(line, at)
    shadow[r] = Number.isNaN(from) ? LOWEST_M : from
    gap[r] = Number.isNaN(from) ? 0 : Number.POSITIVE_INFINITY
  }
  // The rays of the first line, one line before it.
  for (let c = 0; c <= cells; c++) enter(offset + c, c + slant, -1)

  for (let k = 0; k < lines; k++) {
    const line = first + k * next
    const start = slant * k + offset
    const whole = Math.floor(start)
    const part = start - whole
    for (let c = 0; c < cells; c++) {
      const i = line + c * cellStep
      const h = heights[i] as number
      if (Number.isNaN(h)) {
        if (field) field[i] = h
        continue
      }
      const r = whole + c
      const a = shadow[r] as number
      const under = a + ((shadow[r + 1] as number) - a) * part - drop
      const since = Math.min(gap[r] as number, gap[r + 1] as number) + stepM
      /** The highest shadow that ground not known could cast here. */
      const doubt = since <= gapEnds ? HIGHEST_M - since * perMetre : LOWEST_M
      if (field) {
        const top = Math.max(under, h)
        field[i] = doubt > top ? Number.NaN : top
      }
      out[i] = under > h ? SHADE : doubt > h ? UNKNOWN : SUN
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
    // The next line may take in one ray more, by the side of the sun.
    if (slant !== 0) {
      const r = slant > 0 ? whole + cells + 1 : whole - 1
      enter(r, r - start, k)
    }
  }
  return out
}

/** A grid with its place among others: in cells of any one size, the same for all. */
export interface PlacedGrid extends HeightGrid {
  /** Its corner, and how many of those cells one of its own is across. */
  x: number
  y: number
  scale: number
}

/**
 * `shadeGrid` of grids one inside another, finest first, each with the shadows that reach it from
 * the coarser ones: ground far away needs less detail, and a pass over it costs little. The last
 * one is `SHADE_REACH_M` wider than the others all round; its own answer is unknown on the side of
 * the sun, for as far as terrain outside it could cast a shadow.
 */
export function shadeNested(grids: readonly PlacedGrid[], sun: Sun): Uint8Array[] {
  if (sun.altitude <= 0) return grids.map((grid) => shadeGrid(grid, sun))
  /** The shadow over the cells of each grid that is done, finest first. */
  const fields: { grid: PlacedGrid; field: Float32Array }[] = []
  const shades: Uint8Array[] = []
  for (const grid of [...grids].reverse()) {
    const incoming = (x: number, y: number) => {
      const wx = grid.x + (x + 0.5) * grid.scale
      const wy = grid.y + (y + 0.5) * grid.scale
      for (const { grid: outer, field } of fields) {
        // From the middle of a fine cell to the middles of the coarse ones.
        const cx = (wx - outer.x) / outer.scale - 0.5
        const cy = (wy - outer.y) / outer.scale - 0.5
        const x0 = Math.floor(cx)
        const y0 = Math.floor(cy)
        if (x0 < 0 || y0 < 0 || x0 + 1 >= outer.width || y0 + 1 >= outer.height) continue
        const at = (i: number, j: number) => field[j * outer.width + i] as number
        const [px, py] = [cx - x0, cy - y0]
        const north = at(x0, y0) * (1 - px) + at(x0 + 1, y0) * px
        const south = at(x0, y0 + 1) * (1 - px) + at(x0 + 1, y0 + 1) * px
        return north * (1 - py) + south * py
      }
      return Number.NaN
    }
    // The finest is asked by none.
    const field = grid === grids[0] ? undefined : new Float32Array(grid.heights.length)
    shades.unshift(shadeGrid(grid, sun, incoming, field))
    if (field) fields.unshift({ grid, field })
  }
  return shades
}
