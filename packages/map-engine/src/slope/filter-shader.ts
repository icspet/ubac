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
 * The hatch chosen in #214: a light line beside a dark one, and a gap of the same width that
 * leaves the slope classes as they are. Opaque enough that no class under it turns it green or
 * warm. Widths in tile pixels.
 */
export const HATCH = {
  period: 8,
  line: { colour: blau[50], alpha: 0.95, width: 2 },
  casing: { colour: blau[900], alpha: 0.85, width: 2 },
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
uniform float slopeMin2, slopeMax2, aspectMin2, elevationMin, elevationMax;
uniform int sectors;
// The window of the elevation tile to paint: its corner, and output pixels per elevation pixel.
uniform ivec2 corner;
uniform int scale;
// For the comparison with the CPU: every matching pixel painted, with no hatch.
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

void main() {
  size = textureSize(centre, 0).x;
  // Image row 0 is the top of the canvas.
  ivec2 pixel = ivec2(int(gl_FragCoord.x), size - 1 - int(gl_FragCoord.y));
  int x = corner.x + pixel.x / scale, y = corner.y + pixel.y / scale;
  int a = at(x - 1, y - 1), b = at(x, y - 1), c = at(x + 1, y - 1);
  int d = at(x - 1, y), e = at(x, y), f = at(x + 1, y);
  int g = at(x - 1, y + 1), h = at(x, y + 1), k = at(x + 1, y + 1);
  float east_ = float(c + 2 * f + k - (a + 2 * d + g));
  float south_ = float(g + 2 * h + k - (a + 2 * b + c));
  float m2 = east_ * east_ + south_ * south_;
  float height = float(e);
  if (slopeMin2 >= 0.0 && m2 < slopeMin2) discard;
  if (slopeMax2 >= 0.0 && m2 >= slopeMax2) discard;
  if (elevationMin >= 0.0 && height < elevationMin) discard;
  if (elevationMax >= 0.0 && height >= elevationMax) discard;
  if (sectors != 0) {
    if (m2 < aspectMin2) discard;
    // Downhill: towards (east, north) = (-east_, south_). Sectors clockwise from north.
    float ex = -east_, no = south_, ae = abs(ex), an = abs(no);
    int sector;
    if (ae < an * TAN_HALF_SECTOR) sector = no >= 0.0 ? 0 : 4;
    else if (an < ae * TAN_HALF_SECTOR) sector = ex >= 0.0 ? 2 : 6;
    else sector = ex >= 0.0 ? (no >= 0.0 ? 1 : 3) : (no >= 0.0 ? 7 : 5);
    if ((sectors & (1 << sector)) == 0) discard;
  }
  // A match in a gap of the hatch is kept, and clear: the occlusion query counts it.
  int stripe = (pixel.x + pixel.y) % ${HATCH.period};
  if (solid) colour = vec4(1.0);
  else if (stripe < ${HATCH.line.width}) colour = ${premultiplied(HATCH.line)};
  else if (stripe < ${HATCH.line.width + HATCH.casing.width}) colour = ${premultiplied(HATCH.casing)};
  else colour = vec4(0.0);
}`
