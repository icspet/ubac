/**
 * The terrain filter as a fragment shader: the same window, corners and comparisons as
 * `tileTerrain` and `matchTerrain`, which `apps/web/e2e/filter-pixels.spec.ts` holds it to.
 * Elevations stay integers (metres * 256 + offset), so the Horn sums are exact, and slope is
 * compared as squared gradient against the tangent of each limit: GLSL ES does not say how
 * precise `atan` is.
 */
import { blau } from '@ubac/design-tokens'
import { ASPECTS } from '../bulletin/read'
import type { TerrainFilter } from './filter'
import { ASPECT_MIN_SLOPE } from './slope'

/**
 * What marks matching ground (#264): a soft blue with a darker edge. Each tile is painted once, at
 * zoom 13, so nothing changes on zoom. `size` is the painted tile's side and `width` the edge's,
 * both in painted pixels.
 */
export const MARK = {
  size: 1024,
  fill: { colour: blau[600], alpha: 0.38 },
  edge: { colour: blau[900], alpha: 0.95, width: 1 },
} as const

/** No limit: below or above anything a tile can hold. */
const NONE = -1

export interface FilterUniforms {
  /** Squared gradient, in the units of the Horn sums of raw elevations. -1: no limit. */
  slopeMin2: number
  slopeMax2: number
  aspectMin2: number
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

/** `cellSize` is metres per pixel of the elevation tile. */
export function filterUniforms(filter: TerrainFilter, cellSize: number): FilterUniforms {
  const limit2 = (degrees: number | undefined) =>
    degrees === undefined ? NONE : (Math.tan((degrees * Math.PI) / 180) * 8 * cellSize * 256) ** 2
  return {
    slopeMin2: limit2(filter.slopeMin),
    slopeMax2: limit2(filter.slopeMax),
    aspectMin2: limit2(ASPECT_MIN_SLOPE) as number,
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

export const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D centre, north, south, west, east;
uniform bool hasNorth, hasSouth, hasWest, hasEast;
uniform float slopeMin2, slopeMax2, aspectMin2, elevationMin, elevationMax, wholeWindow;
uniform int sectors;
// Painted pixels per elevation pixel, along a side.
uniform int scale;
// For the comparison with the CPU: every matching pixel painted alike.
uniform bool solid;
out vec4 colour;

const float TAN_HALF_SECTOR = ${Math.tan(Math.PI / ASPECTS.length).toFixed(10)};

int size;

int raw(sampler2D t, int x, int y) {
  ivec3 c = ivec3(texelFetch(t, ivec2(x, y), 0).rgb * 255.0 + 0.5);
  return (c.r << 16) + (c.g << 8) + c.b;
}

int inside(int v) { return clamp(v, 0, size - 1); }

// The ring of padElevation, from the four sides only.
int at(int x, int y) {
  bool ox = x < 0 || x >= size, oy = y < 0 || y >= size;
  if (!ox && !oy) return raw(centre, x, y);
  int wx = (x + size) % size, wy = (y + size) % size;
  if (x < 0 && hasWest) return raw(west, wx, inside(y));
  if (x >= size && hasEast) return raw(east, wx, inside(y));
  if (y < 0 && hasNorth) return raw(north, inside(x), wy);
  if (y >= size && hasSouth) return raw(south, inside(x), wy);
  return raw(centre, inside(x), inside(y));
}

// Whether the elevation pixel matches. Outside the tile, as far as the sides reach.
bool matches(ivec2 p) {
  int x = p.x, y = p.y;
  if (wholeWindow > 0.0 && ((x == 0 && !hasWest) || (x == size - 1 && !hasEast) ||
      (y == 0 && !hasNorth) || (y == size - 1 && !hasSouth))) return false;
  int a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x + 1, y - 1);
  int d = at(x - 1, y), e = at(x, y), f = at(x + 1, y);
  int g = at(x - 1, y + 1), h = at(x, y + 1), k = at(x + 1, y + 1);
  float east_ = float(c + 2 * f + k - (a + 2 * d + g));
  float south_ = float(g + 2 * h + k - (a + 2 * b + c));
  float m2 = east_ * east_ + south_ * south_;
  float height = float(e);
  if (slopeMin2 >= 0.0 && m2 < slopeMin2) return false;
  if (slopeMax2 >= 0.0 && m2 >= slopeMax2) return false;
  if (elevationMin >= 0.0 && height < elevationMin) return false;
  if (elevationMax >= 0.0 && height >= elevationMax) return false;
  if (sectors != 0) {
    if (m2 < aspectMin2) return false;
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

// A painted pixel to elevation pixel: floored, so one left of the tile is in the pixel before it.
// Past a side that is not in memory the tile's own pixel answers, so no edge is drawn there.
bool matchesPainted(ivec2 q) {
  ivec2 p = ivec2(floor(vec2(q) / float(scale)));
  if ((p.x < 0 && !hasWest) || (p.x >= size && !hasEast)) p.x = inside(p.x);
  if ((p.y < 0 && !hasNorth) || (p.y >= size && !hasSouth)) p.y = inside(p.y);
  return matches(p);
}

void main() {
  size = textureSize(centre, 0).x;
  // Image row 0 is the top of the canvas.
  ivec2 q = ivec2(int(gl_FragCoord.x), size * scale - 1 - int(gl_FragCoord.y));
  if (!matchesPainted(q)) discard;
  ivec2 across = ivec2(${MARK.edge.width}, 0), down = across.yx;
  bool edge = !matchesPainted(q + across) || !matchesPainted(q - across) ||
    !matchesPainted(q + down) || !matchesPainted(q - down);
  if (solid) colour = vec4(1.0);
  else if (edge) colour = ${premultiplied(MARK.edge)};
  else colour = ${premultiplied(MARK.fill)};
}`
