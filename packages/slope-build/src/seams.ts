import { decodeTerrariumTile } from '@ubac/map-engine/slope'
import type { DemImage } from './dem-reader'
import { tileBbox } from './regions'

/** Parts a side of a tile is measured in, so that a step on a stretch of it shows. */
export const PARTS = 8
/** The step that turns a slope by this much is a seam: the tolerance of SC-002 (spec 001). */
const SEAM_DEGREES = 3

/** Metres of step that change the slope read across a border, over two pixels, by the tolerance. */
export const seamStep = (cellSize: number) =>
  Math.tan((SEAM_DEGREES * Math.PI) / 180) * 2 * cellSize

/** The two lines of pixels on each side of a tile, the outer one first, and two in its middle. */
export interface Edges {
  source: DemImage['source']
  north: Strip
  south: Strip
  west: Strip
  east: Strip
  /** Two borders that are none, inside one tile: what the ground alone gives. */
  inside: readonly (readonly [Strip, Strip])[]
}
type Strip = readonly [Float32Array, Float32Array]

export function edgesOf({ image, source }: DemImage): Edges {
  const size = image.width
  if (image.height !== size) throw new Error(`Tile is ${size}x${image.height}, expected a square`)
  const heights = decodeTerrariumTile(image.data)
  const row = (y: number) => heights.slice(y * size, (y + 1) * size)
  const column = (x: number) =>
    Float32Array.from({ length: size }, (_, y) => heights[y * size + x] as number)
  const half = size / 2
  const pair = (line: (at: number) => Float32Array, outer: number, inner: number): Strip => [
    line(outer),
    line(inner),
  ]
  return {
    source,
    north: pair(row, 0, 1),
    south: pair(row, size - 1, size - 2),
    west: pair(column, 0, 1),
    east: pair(column, size - 1, size - 2),
    inside: [
      [pair(column, half - 1, half - 2), pair(column, half, half + 1)],
      [pair(row, half - 1, half - 2), pair(row, half, half + 1)],
    ],
  }
}

/**
 * The step between the middle two of four heights in a row, one pixel apart: how much more they
 * differ than each pair beside them does. Only where it is more, or less, than both: at a crest or
 * the foot of a face the ground changes from one to the other, and that is no step. NaN when one of
 * the four is unknown, as both sides are needed to tell.
 */
export function stepOf(p: number, q: number, r: number, s: number): number {
  const before = r - q - (q - p)
  const after = r - q - (s - r)
  if (Number.isNaN(before + after)) return Number.NaN
  if (before * after <= 0) return 0
  return Math.abs(before) < Math.abs(after) ? before : after
}

/**
 * The step between two sides that touch, in metres, in each of `PARTS` stretches: what the height
 * changes across the border beyond what the ground on both sides was already doing. The median of
 * the stretch, so that a cliff that crosses the border is not a step.
 */
export function stepsBetween([a1, a2]: Strip, [b1, b2]: Strip): number[] {
  const length = a1.length / PARTS
  return Array.from({ length: PARTS }, (_, part) => {
    const steps = new Float32Array(length)
    for (let i = 0; i < length; i++) {
      const at = part * length + i
      const [p, q, r, s] = [a2[at], a1[at], b1[at], b2[at]] as [number, number, number, number]
      steps[i] = stepOf(p, q, r, s)
    }
    steps.sort()
    return ((steps[length / 2 - 1] as number) + (steps[length / 2] as number)) / 2
  })
}

/** One stretch of border with a step. */
export interface Seam {
  lon: number
  lat: number
  /** Metres, from the west or north side to the other. */
  step: number
  between: string
}

/** What one kind of border holds, such as `planet-overscaled | regional`. */
export interface BorderKind {
  stretches: number
  seams: number
  /** The largest step, in metres. */
  worst: number
}

export interface SeamCount {
  kinds: Record<string, BorderKind>
  seams: Seam[]
}

/** The middle of a tile, where there is no border. */
export const INSIDE = 'inside a tile'

/** Counts the borders of a tile with its east and south neighbours, and its own middle. */
export function countSeams(
  count: SeamCount,
  tile: { z: number; x: number; y: number },
  edges: Edges,
  neighbours: { east?: Edges | undefined; south?: Edges | undefined },
  cellSize: number,
) {
  const { west, east, north, south } = tileBbox(tile.z, tile.x, tile.y)
  const limit = seamStep(cellSize)
  const add = (between: string, steps: number[], at: (part: number) => [number, number]) => {
    count.kinds[between] ??= { stretches: 0, seams: 0, worst: 0 }
    const kind = count.kinds[between]
    for (const [part, step] of steps.entries()) {
      kind.stretches++
      kind.worst = Math.max(kind.worst, Math.abs(step))
      if (Math.abs(step) < limit) continue
      kind.seams++
      if (between === INSIDE) continue
      const [lon, lat] = at((part + 0.5) / PARTS)
      count.seams.push({ lon, lat, step, between })
    }
  }
  const kindOf = (other: Edges) => [edges.source, other.source].sort().join(' | ')
  for (const [a, b] of edges.inside) add(INSIDE, stepsBetween(a, b), () => [west, north])
  if (neighbours.east) {
    add(kindOf(neighbours.east), stepsBetween(edges.east, neighbours.east.west), (t) => [
      east,
      north + (south - north) * t,
    ])
  }
  if (neighbours.south) {
    add(kindOf(neighbours.south), stepsBetween(edges.south, neighbours.south.north), (t) => [
      west + (east - west) * t,
      south,
    ])
  }
}
