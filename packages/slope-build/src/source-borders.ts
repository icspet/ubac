import type { Layer } from '@ubac/map-engine/mvt-read'
import { type BorderKind, type Seam, stepOf } from './seams'

type Point = [number, number]
export interface Border {
  /** The model whose outline this is, by its name at Mapterhorn. */
  source: string
  /** In pixels of the tile. */
  line: Point[]
}

/** Pixels of border measured together. */
const STRETCH = 64
/** How far from the outline the step is looked for, in pixels: the models are joined near it. */
const REACH = 8
/** The outline falls anywhere in a pixel: a step looked for at whole pixels from it can be missed. */
const FINE = 0.25
/** The control runs beside the border, this many pixels away: there the ground is one model's. */
const ASIDE = 40

/** The outlines in a coverage tile, without the sides where the tile format cut them. */
export function bordersOf(layers: readonly Layer[], size: number): Border[] {
  const borders: Border[] = []
  for (const { name, extent, features } of layers) {
    if (name !== 'coverage') continue
    const cut = (a: Point, b: Point) =>
      [0, 1].some((axis) => {
        const [p, q] = [a[axis] as number, b[axis] as number]
        return p === q && (p <= 0 || p >= extent)
      })
    for (const { tags, geometry } of features) {
      for (const ring of geometry()) {
        let line: Point[] = []
        const end = () => {
          if (line.length > 1) borders.push({ source: tags.source ?? 'unknown', line })
          line = []
        }
        for (let i = 0; i < ring.length; i++) {
          const [a, b] = [ring[i], ring[(i + 1) % ring.length]] as [Point, Point]
          if (cut(a, b)) {
            end()
            continue
          }
          const scale = size / extent
          if (line.length === 0) line.push([a[0] * scale, a[1] * scale])
          line.push([b[0] * scale, b[1] * scale])
        }
        end()
      }
    }
  }
  return borders
}

interface Walked {
  at: Point
  /** Across the line, one pixel long. */
  across: Point
}

/** A point per pixel along a line. */
export function walk(line: readonly Point[]): Walked[] {
  const found: Walked[] = []
  let left = 0
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]] as [Point, Point]
    const length = Math.hypot(bx - ax, by - ay)
    if (length === 0) continue
    const [dx, dy] = [(bx - ax) / length, (by - ay) / length]
    for (; left < length; left++) {
      found.push({ at: [ax + dx * left, ay + dy * left], across: [-dy, dx] })
    }
    left -= length
  }
  return found
}

/** Height between four pixel centres, or NaN off the tile. */
function heightAt(heights: Float32Array, size: number, x: number, y: number): number {
  const [px, py] = [x - 0.5, y - 0.5]
  const [x0, y0] = [Math.floor(px), Math.floor(py)]
  if (x0 < 0 || y0 < 0 || x0 + 1 >= size || y0 + 1 >= size) return Number.NaN
  const [fx, fy] = [px - x0, py - y0]
  const h = (dx: number, dy: number) => heights[(y0 + dy) * size + x0 + dx] as number
  return (h(0, 0) * (1 - fx) + h(1, 0) * fx) * (1 - fy) + (h(0, 1) * (1 - fx) + h(1, 1) * fx) * fy
}

const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] as number

/**
 * The step along a stretch of border, in metres, as in `stepsBetween`: at each distance across it
 * the median of the stretch, and of those the largest. Undefined where too little is on the tile.
 */
export function stepAcross(
  heights: Float32Array,
  size: number,
  stretch: readonly Walked[],
  aside = 0,
): number | undefined {
  let largest: number | undefined
  for (let d = aside - REACH; d <= aside + REACH; d += FINE) {
    const steps: number[] = []
    for (const { at, across } of stretch) {
      const h = (k: number) =>
        heightAt(heights, size, at[0] + across[0] * (d + k), at[1] + across[1] * (d + k))
      const [p, q, r, s] = [h(-1.5), h(-0.5), h(0.5), h(1.5)]
      const step = stepOf(p, q, r, s)
      if (Number.isFinite(step)) steps.push(step)
    }
    if (steps.length < STRETCH / 2) continue
    const step = median(steps)
    if (largest === undefined || Math.abs(step) > Math.abs(largest)) largest = step
  }
  return largest
}

export interface BorderCount {
  /** By model. `control` counts the same measure beside the border. */
  sources: Record<string, BorderKind & { control: number; controlled: number }>
  seams: Seam[]
}

/** Measures the borders of one tile. `place` turns pixels into longitude and latitude. */
export function countBorders(
  count: BorderCount,
  heights: Float32Array,
  size: number,
  borders: readonly Border[],
  limit: number,
  place: (at: Point) => { lon: number; lat: number },
) {
  for (const { source, line } of borders) {
    const points = walk(line).filter(({ at: [x, y] }) => x >= 0 && y >= 0 && x < size && y < size)
    for (let from = 0; from + STRETCH <= points.length; from += STRETCH) {
      const stretch = points.slice(from, from + STRETCH)
      const step = stepAcross(heights, size, stretch)
      if (step === undefined) continue
      count.sources[source] ??= { stretches: 0, seams: 0, worst: 0, control: 0, controlled: 0 }
      const kind = count.sources[source]
      kind.stretches++
      kind.worst = Math.max(kind.worst, Math.abs(step))
      const beside = stepAcross(heights, size, stretch, ASIDE)
      if (beside !== undefined) {
        kind.controlled++
        if (Math.abs(beside) >= limit) kind.control++
      }
      if (Math.abs(step) < limit) continue
      kind.seams++
      const middle = stretch[STRETCH / 2] as Walked
      count.seams.push({ ...place(middle.at), step, between: source })
    }
  }
}
