/**
 * The terrain filter as a fragment shader: the same window, corners and comparisons as
 * `tileTerrain` and `matchTerrain` at z13, and as `groundBetween` above it, which
 * `apps/web/e2e/filter-pixels.spec.ts` holds it to. Elevations stay integers (metres * 256 +
 * offset), so the Horn sums are exact. At z13 slope is compared as squared gradient against the
 * tangent of each limit, as GLSL ES does not say how precise `atan` is. Finer, degrees are what is
 * interpolated, as the slope colours are, so degrees are compared, with an arctangent of its own.
 */
import { blau } from '@ubac/design-tokens'
import { ASPECTS } from '../bulletin/read'
import type { TerrainFilter } from './filter'
import { ASPECT_MIN_SLOPE } from './slope'

/**
 * What marks matching ground (#264): a soft blue with a darker edge. `size` is the side of a painted
 * z13 tile (finer tiles are `FINE_SIZE`) and `width` the edge's, both in painted pixels.
 */
export const MARK = {
  size: 1024,
  fill: { colour: blau[600], alpha: 0.38 },
  edge: { colour: blau[900], alpha: 0.95, width: 1 },
} as const

/** The side of a painted tile finer than z13: that of a slope tile, so that their pixels agree. */
export const FINE_SIZE = 512

/** No limit: below or above anything a tile can hold. */
const NONE = -1

export interface FilterUniforms {
  /**
   * The slope limits and the gentlest slope with an aspect. At z13, squared gradients in the units
   * of the Horn sums of raw elevations; between the pixels, degrees. -1: no limit.
   */
  slopeMin: number
  slopeMax: number
  aspectSteep: number
  /** The squared gradient under which there is no aspect. */
  aspectMin2: number
  /** The Horn sum of raw elevations for a gradient of 1. */
  run: number
  /** One bit per aspect, in the order of `ASPECTS`. 0: every aspect. */
  sectors: number
  /** Raw Terrarium values. -1: no limit. */
  elevationMin: number
  elevationMax: number
  /**
   * 1: a pixel whose window reaches a side that is not in memory does not match. The side repeats
   * the edge pixel, which halves the slope along it, so under a slope maximum steep ground there
   * would pass for gentler ground.
   */
  wholeWindow: 0 | 1
}

const rawElevation = (metres: number | undefined) =>
  metres === undefined ? NONE : (metres + 32768) * 256

/**
 * `cellSize` is metres per pixel of the elevation tile. `between` is for a tile finer than z13,
 * painted between its pixels.
 */
export function filterUniforms(
  filter: TerrainFilter,
  cellSize: number,
  between = false,
): FilterUniforms {
  const run = 8 * cellSize * 256
  const gradient2 = (degrees: number) => (Math.tan((degrees * Math.PI) / 180) * run) ** 2
  const limit = (degrees: number | undefined) =>
    degrees === undefined ? NONE : between ? degrees : gradient2(degrees)
  return {
    slopeMin: limit(filter.slopeMin),
    slopeMax: limit(filter.slopeMax),
    aspectSteep: limit(ASPECT_MIN_SLOPE),
    aspectMin2: gradient2(ASPECT_MIN_SLOPE),
    run,
    sectors: filter.sectors.reduce((bits, a) => bits | (1 << ASPECTS.indexOf(a)), 0),
    elevationMin: rawElevation(filter.elevationMin),
    elevationMax: rawElevation(filter.elevationMax),
    wholeWindow: filter.slopeMax === undefined ? 0 : 1,
  }
}

const premultiplied = ({ colour, alpha }: { colour: string; alpha: number }) => {
  const [r, g, b] = [1, 3, 5].map((i) =>
    ((Number.parseInt(colour.slice(i, i + 2), 16) / 255) * alpha).toFixed(4),
  )
  return `vec4(${r}, ${g}, ${b}, ${alpha.toFixed(4)})`
}

export const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

/** The place of a tile in the 3 x 3 around the centre one, as \`filter-painter.ts\` binds them. */
const PLACES = 9

/** What both passes need to know of the tiles around the centre one. */
const TILES_AROUND = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp isampler2D;
// One bit per place that has its tile.
uniform int present;
// The square of the centre tile that is painted, in its pixels, and the side of that tile.
uniform ivec2 origin;
uniform int side, size;

// Where a tile is from the centre one: each of x and y is -1, 0 or 1.
bool there(ivec2 t) {
  return all(lessThanEqual(abs(t), ivec2(1))) && (present & (1 << ((t.y + 1) * 3 + t.x + 1))) != 0;
}`

/**
 * The first pass: every elevation pixel that the painted square reads, one past it on each side,
 * with its elevation, its two Horn sums and whether its window reaches ground that is not in
 * memory. Integers, so nothing is rounded.
 *
 * The filter is painted in two passes because one shader for both was too much for the Direct3D
 * compiler of Windows, which lost the context.
 */
export const GROUND_SHADER = `${TILES_AROUND}
uniform sampler2D ${Array.from({ length: PLACES }, (_, i) => `tile${i}`).join(', ')};
out ivec4 ground;

int raw(ivec2 t, int x, int y) {
  ivec2 p = ivec2(x, y);
  vec4 texel;
  switch ((t.y + 1) * 3 + t.x + 1) {
${Array.from({ length: PLACES }, (_, i) => `    case ${i}: texel = texelFetch(tile${i}, p, 0); break;`).join('\n')}
  }
  ivec3 c = ivec3(texel.rgb * 255.0 + 0.5);
  return (c.r << 16) + (c.g << 8) + c.b;
}

int inside(int v) { return clamp(v, 0, size - 1); }
int past(int v) { return v < 0 ? -1 : v >= size ? 1 : 0; }

// groundAround of the tile at t: its elevations and one past them, from its side neighbours.
int at(ivec2 t, int x, int y) {
  int dx = past(x), dy = past(y);
  ivec2 from = t, p = ivec2(inside(x), inside(y));
  if (dx != 0 && there(t + ivec2(dx, 0))) {
    from.x += dx;
    p.x = (x + size) % size;
  } else if (dy != 0 && there(t + ivec2(0, dy))) {
    from.y += dy;
    p.y = (y + size) % size;
  }
  return raw(from, p.x, p.y);
}

// Whether the window of the elevation pixel p reaches ground that is not in memory.
bool unsure(ivec2 p) {
  if (p.x <= 0 && !there(ivec2(-1, 0))) return true;
  if (p.x >= size - 1 && !there(ivec2(1, 0))) return true;
  if (p.y <= 0 && !there(ivec2(0, -1))) return true;
  if (p.y >= size - 1 && !there(ivec2(0, 1))) return true;
  // Past the tile and near its corner, the window reaches the diagonal tile. Only finer than z13:
  // at z13 nothing past the tile is painted, and the diagonal tiles are not read.
  if (side == size || (past(p.x) == 0 && past(p.y) == 0)) return false;
  ivec2 d = ivec2(p.x <= 0 ? -1 : p.x >= size - 1 ? 1 : 0, p.y <= 0 ? -1 : p.y >= size - 1 ? 1 : 0);
  return d.x != 0 && d.y != 0 && !there(d);
}

// The elevation pixel p of the centre tile or just past it, as its own tile gives it.
void main() {
  ivec2 p = origin - 1 + ivec2(gl_FragCoord.xy);
  ivec2 q = p;
  ivec2 t = ivec2(past(q.x), past(q.y));
  if (!there(t)) {
    q = ivec2(p.x, inside(p.y));
    t = ivec2(past(q.x), past(q.y));
  }
  if (!there(t)) {
    q = ivec2(inside(p.x), p.y);
    t = ivec2(past(q.x), past(q.y));
  }
  if (!there(t)) {
    q = ivec2(inside(p.x), inside(p.y));
    t = ivec2(0);
  }
  q -= t * size;
  int x = q.x, y = q.y;
  int a = at(t, x - 1, y - 1), b = at(t, x, y - 1), c = at(t, x + 1, y - 1);
  int d = at(t, x - 1, y), e = at(t, x, y), f = at(t, x + 1, y);
  int g = at(t, x - 1, y + 1), h = at(t, x, y + 1), k = at(t, x + 1, y + 1);
  ground = ivec4(e, c + 2 * f + k - (a + 2 * d + g), g + 2 * h + k - (a + 2 * b + c),
    int(unsure(p)));
}`

/** The second pass: the painted pixels, from what the first one found. */
export const FRAGMENT_SHADER = `${TILES_AROUND}
uniform isampler2D grounds;
uniform float slopeMin, slopeMax, aspectSteep, aspectMin2, run, elevationMin, elevationMax;
uniform float wholeWindow;
uniform int sectors;
// Painted pixels per elevation pixel, along a side.
uniform int scale;
// For the comparison with the CPU: every matching pixel painted alike.
uniform bool solid;
out vec4 colour;

const float TAN_HALF_SECTOR = ${Math.tan(Math.PI / ASPECTS.length).toFixed(10)};

// A tile finer than z13: painted between the elevation pixels.
bool between;

// Elevation, the two Horn sums, and 1 where unsure.
ivec4 ground(ivec2 p) { return texelFetch(grounds, p - origin + 1, 0); }

float m2Of(ivec4 g) { return float(g.y) * float(g.y) + float(g.z) * float(g.z); }

// The arctangent to the last bits of a float (Cephes \`atanf\`). The GPU's own was off by up to
// 0.0005 degrees, which marked ground the card read as 44.9 under a 45 degree maximum.
float degreesOf(ivec4 g) {
  float x = sqrt(m2Of(g)) / run, from = 0.0;
  if (x > 2.414213562) {
    from = 90.0;
    x = -1.0 / x;
  } else if (x > 0.414213562) {
    from = 45.0;
    x = (x - 1.0) / (x + 1.0);
  }
  float z = x * x;
  float poly = ((8.05374449538e-2 * z - 1.38776856032e-1) * z + 1.99777106478e-1) * z -
    3.33329491539e-1;
  return from + degrees(poly * z * x + x);
}

bool passes(float height, float steep, float east_, float south_) {
  float m2 = east_ * east_ + south_ * south_;
  if (slopeMin >= 0.0 && steep < slopeMin) return false;
  if (slopeMax >= 0.0 && steep >= slopeMax) return false;
  if (elevationMin >= 0.0 && height < elevationMin) return false;
  if (elevationMax >= 0.0 && height >= elevationMax) return false;
  if (sectors != 0) {
    if (steep < aspectSteep || m2 < aspectMin2) return false;
    // Downhill: towards (east, north) = (-east_, south_). Sectors clockwise from north.
    float ex = -east_, no = south_, ae = abs(ex), an = abs(no);
    int sector;
    if (ae < an * TAN_HALF_SECTOR) sector = no >= 0.0 ? 0 : 4;
    else if (an < ae * TAN_HALF_SECTOR) sector = ex >= 0.0 ? 2 : 6;
    else sector = ex >= 0.0 ? (no >= 0.0 ? 1 : 3) : (no >= 0.0 ? 7 : 5);
    if ((sectors & (1 << sector)) == 0) return false;
  }
  return true;
}

// Whether the painted pixel q matches, counted from the corner of the painted tile. Past a side
// that is not in memory the tile's own pixel answers, so no edge is drawn there.
bool matches(ivec2 q) {
  int last = side * scale - 1;
  if ((q.x < 0 && origin.x == 0 && !there(ivec2(-1, 0))) ||
      (q.x > last && origin.x + side == size && !there(ivec2(1, 0)))) q.x = clamp(q.x, 0, last);
  if ((q.y < 0 && origin.y == 0 && !there(ivec2(0, -1))) ||
      (q.y > last && origin.y + side == size && !there(ivec2(0, 1)))) q.y = clamp(q.y, 0, last);
  if (!between) {
    // The elevation pixel that holds it, floored: one left of the tile is in the pixel before it.
    ivec4 g = ground(ivec2(floor(vec2(q) / float(scale))));
    if (wholeWindow > 0.0 && g.w != 0) return false;
    return passes(float(g.x), m2Of(g), float(g.y), float(g.z));
  }
  // The four elevation pixels around its centre, where whole numbers are centres of pixels.
  vec2 pos = vec2(origin) + (vec2(q) + 0.5) / float(scale) - 0.5;
  ivec2 p = ivec2(floor(pos));
  vec2 part = pos - vec2(p);
  ivec4 a = ground(p), b = ground(p + ivec2(1, 0)), c = ground(p + ivec2(0, 1)),
    d = ground(p + ivec2(1, 1));
  if (wholeWindow > 0.0 && (a.w | b.w | c.w | d.w) != 0) return false;
#define BETWEEN(nw, ne, sw, se) mix(mix(nw, ne, part.x), mix(sw, se, part.x), part.y)
  return passes(
    BETWEEN(float(a.x), float(b.x), float(c.x), float(d.x)),
    BETWEEN(degreesOf(a), degreesOf(b), degreesOf(c), degreesOf(d)),
    BETWEEN(float(a.y), float(b.y), float(c.y), float(d.y)),
    BETWEEN(float(a.z), float(b.z), float(c.z), float(d.z)));
}

void main() {
  between = side < size;
  // Image row 0 is the top of the canvas.
  ivec2 q = ivec2(int(gl_FragCoord.x), side * scale - 1 - int(gl_FragCoord.y));
  if (!matches(q)) discard;
  ivec2 across = ivec2(${MARK.edge.width}, 0), down = across.yx;
  bool edge = !matches(q + across) || !matches(q - across) ||
    !matches(q + down) || !matches(q - down);
  if (solid) colour = vec4(1.0);
  else if (edge) colour = ${premultiplied(MARK.edge)};
  else colour = ${premultiplied(MARK.fill)};
}`
