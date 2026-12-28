/**
 * The drawn winter map of one tile (spec 019): snow lit by the shape of the ground, rock where it
 * is very steep, and the forest it is told of. A tile and its neighbours meet without a seam,
 * because everything here comes from the ground around a pixel and from its place in the world,
 * never from its place in the tile.
 */
import { hivern } from '@ubac/design-tokens'
import { rgbOf } from '../hex'
import { CLASS_FLOORS } from '../slope/classify'
import { type TileId, tileCentreLatitude } from '../slope/core'
import { groundAround, slopeBlock } from '../slope/interpolate'
import type { ElevationGrid, SideGrids } from '../slope/point'
import { EARTH_CIRCUMFERENCE_M, metersPerPixel } from '../slope/slope'

/** The sun of the drawing, the same at every hour (spec 019): from the south-east, degrees. */
const SUN_AZIMUTH = 135
const SUN_ALTITUDE = 38

/** Rock starts to show at this slope, in degrees, and is at its fullest this many above. */
const ROCK_FROM = 47
const ROCK_RAMP = 9
const ROCK_COVER = 0.9
/** Rock is lit as this much more than the snow round it. */
const ROCK_GLOW = 0.45

/**
 * Far out, a pixel marked from the slope classes is rock even where the coarse relief is smooth:
 * it covers at least the first of these, and up to the second as that relief gets steeper between
 * the two slopes. Such rock is lit less than rock that the relief shows, or it reads as haze.
 */
const FAR_COVER = [0.46, 0.7] as const
const FAR_SLOPE = [42, 60] as const
const FAR_GLOW = 0.25
/**
 * How much the roughness of the coarse ground moves that cover, and the height over the pixels
 * beside, as a part of their size, that is as rough as it gets. Far out the ribs are wider than
 * `ROUGH_RADIUS`.
 */
const FAR_ROUGH = 0.3
const FAR_ROUGH_HEIGHT = 0.15

/**
 * Ground of this slope or more always shows rock, at every zoom and whatever the noise says, or a
 * steep face would read as a snow slope. It covers at least as much as far out, and more as the
 * ground gets steeper and where the grain and the ribs say so, so that it is not one flat tone.
 * Over the degrees before it the noise brings it in, so that its edge is no line.
 */
const STEEP_FROM = CLASS_FLOORS[3]
const STEEP_FADE = 5
const STEEP_COVER = FAR_COVER[0]
/** How much the slope (up to `FAR_SLOPE[1]`), the grain and the ribs add to it. */
const STEEP_TILT = 0.25
const STEEP_ROUGH = 0.2
/**
 * How much darker rock is on the ribs, so that a face shows its shape and is not one flat grey. The
 * grain counts little here, or it reads as spots close up. Never lighter: that would read as snow.
 */
const ROCK_CARVE = 0.35

/** Degrees that the grain and the roughness of the ground move the edge of the rock by. */
const ROCK_GRAIN = 3.5
const ROCK_ROUGH = 8

/** Ribs and grooves: ground this many metres over what is this far around it is as rough as it gets. */
const ROUGH_RADIUS = 15
const ROUGH_HEIGHT = 4
/** Hollows get less light and crests more: the radii in metres that are looked at. */
const HOLLOW_RADII = [30, 100, 300] as const

/** How sharp the edge of the forest is, how much the grain breaks it, and how much it covers. */
const TREE_EDGE = 4
const TREE_GRAIN = 0.35
const TREE_COVER = 0.85

/** Lower than any ground: what an image holds where there is no elevation. */
const NO_ELEVATION = -12_000
/** Ground this low, in metres, is taken for the sea, which the elevation gives as 0: left clear. */
const SEA_LEVEL = 0.5

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** A fixed value from -1 to 1 for a corner of the noise lattice. */
function corner(x: number, y: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 0x7fffffff - 1
}

function valueNoise(x: number, y: number): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const ease = (t: number) => t * t * (3 - 2 * t)
  const [u, v] = [ease(x - i), ease(y - j)]
  const top = corner(i, j) + (corner(i + 1, j) - corner(i, j)) * u
  const low = corner(i, j + 1) + (corner(i + 1, j + 1) - corner(i, j + 1)) * u
  return top + (low - top) * v
}

/**
 * The cells of the grain, in Mercator metres (about 5 and 20 m on the ground), and how much each
 * counts. The wider one counts less, or it shows as smudges close up.
 */
const GRAIN = [
  { cell: 8, share: 1 },
  { cell: 32, share: 0.6 },
] as const
/** Brings the sum of the octaves to a spread of about 1. */
const GRAIN_GAIN = 2

/**
 * The grain at a place of the world, in Mercator metres, around zero. `pixel` is the size of a
 * pixel there: an octave fades out as its cells near two pixels, so from far away the mean is left.
 */
export function grain(east: number, south: number, pixel: number): number {
  let sum = 0
  for (const { cell, share } of GRAIN) {
    const weight = share * clamp(cell / pixel - 2, 0, 1)
    if (weight > 0) sum += weight * valueNoise(east / cell, south / cell)
  }
  return sum * GRAIN_GAIN
}

/**
 * The heights of a tile and of as far past its sides as `reach` pixels, so that they are read by
 * index. The corners outside the tile are never read, and stay empty. `holed` when any is missing.
 */
function heightsAround(centre: ElevationGrid, sides: SideGrids, reach: number) {
  const size = centre.size
  const ground = groundAround(centre, sides)
  const stride = size + 2 * reach
  const heights = new Float32Array(stride * stride)
  let holed = false
  for (let y = -reach; y < size + reach; y++) {
    const inRow = y >= 0 && y < size
    for (let x = -reach; x < size + reach; x++) {
      // Past two sides at once, only the ring that the slope reads.
      const inRing = x >= -1 && x <= size && y >= -1 && y <= size
      if (!inRow && !(x >= 0 && x < size) && !inRing) continue
      const value = inRow && x >= 0 && x < size ? centre.at(x, y) : ground(x, y)
      if (!(value > NO_ELEVATION)) holed = true
      heights[(y + reach) * stride + x + reach] = value
    }
  }
  return { heights, stride, holed }
}

/** What is known of the ground of a tile besides its own relief. */
export interface KnownGround {
  /** Pixels that hold ground of the steepest class, for far out: the rock then comes from it. */
  steep?: ((x: number, y: number) => boolean) | undefined
  /**
   * Over z13, the degrees of each pixel as the slope view and the point card have them, from the
   * z13 relief. The finer relief of the tile can be smoother than that.
   */
  slopes?: Float32Array | undefined
  /** The share of trees of a pixel, 0 to 1, or nothing where there is no data. */
  trees?: ((x: number, y: number) => number | undefined) | undefined
}

/**
 * The RGBA pixels of a tile, row by row. `sides` are the four tiles that share a side with it,
 * less those that do not exist. Far out the relief is smoother than the ground, so `steep` says
 * where the rock is, and no forest is drawn over such a pixel.
 *
 * `trees` says how much forest a pixel has. Where it answers nothing there is no data, and the
 * pixel is left clear: snow is not drawn where there may be forest. Without it, none is drawn. On
 * steep or marked ground with trees, rock takes the place of the snow, or it reads as a clearing.
 */
export function paintWinter(
  { z, x: column, y: row }: TileId,
  centre: ElevationGrid,
  sides: SideGrids,
  { steep, slopes, trees: forestAt }: KnownGround = {},
): Uint8ClampedArray {
  const size = centre.size
  const cell = (metersPerPixel(tileCentreLatitude(z, row), z) * 512) / size
  const pixel = EARTH_CIRCUMFERENCE_M / (2 ** z * size)
  /** A radius in metres as whole pixels, or none where it is under half a pixel. */
  const pixelsIn = (metres: number) => Math.min(size - 1, Math.round(metres / cell))
  const roughAt = pixelsIn(ROUGH_RADIUS)
  const hollows = HOLLOW_RADII.map((radius) => ({ radius, at: pixelsIn(radius) })).filter(
    ({ at }) => at > 0,
  )
  const reach = Math.max(1, roughAt, ...hollows.map(({ at }) => at))
  const { heights, stride, holed } = heightsAround(centre, sides, reach)
  const height = (x: number, y: number) => heights[(y + reach) * stride + x + reach] as number

  const downhill = new Float32Array(2 * size * size)
  const slope = slopeBlock(height, [0, 0, size, size], cell, undefined, downhill)

  /** How far a pixel is over the mean of the four at `at` pixels from it, in metres. */
  const over = (i: number, at: number) => {
    const z0 = heights[i] as number
    const down = at * stride
    let west = heights[i - at] as number
    let east = heights[i + at] as number
    let north = heights[i - down] as number
    let south = heights[i + down] as number
    if (holed) {
      // A sample with no elevation counts as level ground.
      if (!(west > NO_ELEVATION)) west = z0
      if (!(east > NO_ELEVATION)) east = z0
      if (!(north > NO_ELEVATION)) north = z0
      if (!(south > NO_ELEVATION)) south = z0
    }
    return z0 - (west + east + north + south) / 4
  }
  /** Whether a pixel or one that its slope is read from has no elevation. */
  const unknown = (x: number, y: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (!(height(x + dx, y + dy) > NO_ELEVATION)) return true
    }
    return false
  }

  const speckle = (x: number, south: number) =>
    grain((column * size + x + 0.5) * pixel, south, pixel)

  const azimuth = (SUN_AZIMUTH * Math.PI) / 180
  const altitude = (SUN_ALTITUDE * Math.PI) / 180
  const sunEast = Math.sin(azimuth) * Math.cos(altitude)
  const sunNorth = Math.cos(azimuth) * Math.cos(altitude)
  const sunUp = Math.sin(altitude)
  const shade = rgbOf(hivern.ombra)
  const snow = rgbOf(hivern.neu)
  const rock = rgbOf(hivern.roca)
  const wood = rgbOf(hivern.bosc)

  const out = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    const south = (row * size + y + 0.5) * pixel
    for (let x = 0; x < size; x++) {
      if (holed && unknown(x, y)) continue
      const i = y * size + x
      const at = (y + reach) * stride + x + reach
      if ((heights[at] as number) <= SEA_LEVEL) continue
      const share = forestAt?.(x, y)
      if (forestAt && share === undefined) continue
      const east = downhill[2 * i] as number
      const north = downhill[2 * i + 1] as number
      const facing =
        (east * sunEast + north * sunNorth + sunUp) / Math.sqrt(1 + east * east + north * north)

      let open = 0
      for (const hollow of hollows) {
        open += clamp(over(at, hollow.at) / (hollow.radius * 0.5), -1, 1)
      }
      const lit = (0.3 + 0.85 * clamp(facing, 0, 1)) * clamp(0.85 + 0.16 * open, 0.5, 1.1)

      // Fades out where the radius is under a pixel.
      const rough = roughAt > 0 ? clamp(over(at, roughAt) / ROUGH_HEIGHT, -1, 1) : 0
      const degrees = slope[i] as number
      const marked = steep?.(x, y)
      let bare = 0
      // The least that very steep ground shows, and how far a pixel is that steep, 0 to 1.
      let least = 0
      let there = 0
      // How far the rock of a pixel is a rib, 0 to 1.
      let carved = 0
      const steepest = slopes ? Math.max(degrees, slopes[i] as number) : degrees
      if (steepest > ROCK_FROM - 2 * ROCK_GRAIN - ROCK_ROUGH) {
        const noise = speckle(x, south)
        // With the classes, they say where the rock is, and the relief only how it looks.
        if (marked !== false) {
          const past = degrees + ROCK_GRAIN * noise + ROCK_ROUGH * rough - ROCK_FROM
          bare = clamp(past / ROCK_RAMP, 0, 1) * ROCK_COVER
        }
        const into = steepest + ROCK_GRAIN * clamp(noise, -1, 1) - (STEEP_FROM - STEEP_FADE)
        there = steepest >= STEEP_FROM ? 1 : clamp(into / STEEP_FADE, 0, 1)
        const tilt = clamp((steepest - STEEP_FROM) / (FAR_SLOPE[1] - STEEP_FROM), 0, 1)
        const texture = clamp(noise * 0.5 + rough, -1, 1)
        carved = clamp(rough + noise * 0.1, 0, 1)
        const more = STEEP_TILT * tilt + STEEP_ROUGH * Math.max(0, texture)
        least = there * (STEEP_COVER + more)
      }
      let glow = ROCK_GLOW
      if (marked) {
        // From rock that only the classes know of to rock that the relief shows, with no step.
        const shown = bare / ROCK_COVER
        const [lowest, most] = FAR_COVER
        const tilt = clamp((degrees - FAR_SLOPE[0]) / (FAR_SLOPE[1] - FAR_SLOPE[0]), 0, 1)
        const ribs = clamp(over(at, 1) / (cell * FAR_ROUGH_HEIGHT), -1, 1)
        const cover = clamp(lowest + (most - lowest) * tilt + FAR_ROUGH * ribs, lowest, most)
        bare = Math.max(bare, cover)
        carved = Math.max(carved, ribs)
        glow = FAR_GLOW + (ROCK_GLOW - FAR_GLOW) * shown
      }
      bare = Math.max(bare, least)

      let trees = 0
      if (share) {
        const edge = (share - 0.5) * TREE_EDGE + 0.5 + TREE_GRAIN * speckle(x, south)
        const wooded = clamp(edge, 0, 1)
        // A dark rib in the shade would read as trees there.
        carved *= 1 - wooded
        // The rock that the relief shows is over the forest, and no tree is on a marked pixel.
        if (!marked) trees = wooded * TREE_COVER * (1 - bare / ROCK_COVER)
        // What the trees leave of snow on steep ground would read as a clearing: rock takes it.
        bare += (1 - bare) * (marked ? 1 : there) * wooded
      }

      const towards = clamp((lit - 0.3) / 0.75, 0, 1)
      for (let c = 0; c < 3; c++) {
        const from = shade[c as 0]
        const white = from + (snow[c as 0] - from) * towards
        const stone = rock[c as 0] * (glow + lit) * (1 - ROCK_CARVE * carved)
        const colour = white + (stone - white) * bare
        out[4 * i + c] = colour + (wood[c as 0] * (0.55 + 0.9 * lit) - colour) * trees
      }
      out[4 * i + 3] = 255
    }
  }
  return out
}
