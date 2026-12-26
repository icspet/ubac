import { blau, grafit, risc } from '@ubac/design-tokens'
import type { ExpressionSpecification } from 'maplibre-gl'
import { type SlopeClass, slopeClass } from '../slope/classify'
import { PAINTED_FROM, type ProfileColumn } from '../track/profile'
import type { VideoPath } from './path'

/** Under 30° has its own pale colour. No data is dark, so that it is not taken for pale ground dimmed. */
export const GENTLE_COLOUR = blau[100]
export const NO_DATA_COLOUR = grafit[950]

export const slopeColour = (slope: number | null): string => {
  if (slope === null) return NO_DATA_COLOUR
  const steep: SlopeClass | null = slopeClass(slope)
  return steep === null ? GENTLE_COLOUR : risc[steep]
}

/** A part of it could not be read, and what was read does not reach 30°: it is no data. */
export const columnColour = ({ slope, incomplete }: ProfileColumn): string =>
  slopeColour(incomplete && slope !== null && slope < PAINTED_FROM ? null : slope)

const CLEAR = 'rgba(0,0,0,0)'

const faded = (hex: string, alpha: number) => {
  const part = (from: number) => Number.parseInt(hex.slice(from, from + 2), 16)
  return `rgba(${part(1)},${part(3)},${part(5)},${alpha})`
}

/**
 * The colour of the line on the map, by the slope of the ground under it, from its start to a share
 * of its drawing. The jumps between segments are clear. `colour` paints it all in one.
 */
export function lineGradient(
  path: VideoPath,
  columns: readonly ProfileColumn[],
  { alpha = 1, until = 1, colour }: { alpha?: number; until?: number; colour?: string } = {},
): ExpressionSpecification {
  const paint = (column: ProfileColumn) => faded(colour ?? columnColour(column), alpha)
  const stops: [number, string][] = columns.map((column) => [
    path.progress(column.from, 'after'),
    paint(column),
  ])
  for (const gap of path.gaps) {
    const next = columns.find((column) => column.to > gap.metres)
    stops.push([gap.from, CLEAR], [gap.to, next ? paint(next) : CLEAR])
  }
  stops.sort((a, b) => a[0] - b[0])
  if (until < 1) stops.push([until, CLEAR])
  // Each step of an expression has to be further than the one before: of two at one place, the later.
  const steps: [number, string][] = [[0, CLEAR]]
  for (const [at, next] of stops) {
    if (at > until) continue
    const last = steps.at(-1) as [number, string]
    if (at <= last[0]) last[1] = next
    else if (next !== last[1]) steps.push([at, next])
  }
  const [first, ...rest] = steps as [[number, string], ...[number, string][]]
  if (rest.length === 0) rest.push([1, first[1]])
  return ['step', ['line-progress'], first[1], ...rest.flat()] as unknown as ExpressionSpecification
}
