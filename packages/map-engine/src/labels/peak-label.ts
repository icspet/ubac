import type { ExpressionSpecification } from 'maplibre-gl'
import { ELEVATION_FONT } from './fonts'

/** Peak name size, and the elevation under it (spec 002, FR-003: 13 px is the minimum). */
export const PEAK_NAME_SIZE = 14
export const PEAK_ELEVATION_SIZE = 13

/** No peak on Earth is higher; a larger `ele` is a typing mistake in OSM and is not shown. */
const MAX_ELEVATION = 9000

/**
 * Reads the OSM `ele` of a peak as whole metres, or nothing. `ele` is free text: only a plain
 * number counts ("3143", "3368.60"), so "3143 m" or "about 3000" are dropped rather than
 * guessed. Zero, negative and absurd values are dropped as well. The style expressions below do
 * the same on the tile data, and a test keeps the two in step.
 */
export function parseElevation(raw: unknown): number | undefined {
  if (typeof raw !== 'number' && typeof raw !== 'string') return undefined
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value) || value <= 0 || value > MAX_ELEVATION) return undefined
  return Math.round(value)
}

/** "3143 m": whole metres, no thousands separator (decision 4). Empty when there is no elevation. */
export function formatElevation(raw: unknown): string {
  const metres = parseElevation(raw)
  return metres === undefined ? '' : `${metres} m`
}

const SORT_PROMINENCE_MAX = 2000
const SORT_PROMINENCE_STEP = 4
const SORT_ELEVATION_STEP = 2
const SORT_ELEVATION_MAX = 4095

/**
 * Where a peak ranks when labels collide: elevation first (in steps of 2 m, up to 8190 m), then
 * prominence only as a tie-breaker (steps of 4 m, up to 2000 m): only 3 to 4 % of OSM peaks carry it, so
 * ranking by it first would let a minor tagged peak beat a higher untagged one (Alex, 2026-12-20; revisit if
 * prominence is ever computed from the DEM). The same rank `ubac-muntanya.yml` gives a peak, so the
 * client and the build agree. MapLibre places the lower key first, so the key is negative: the
 * best peak has the lowest. It fits in 22 bits, the range of a sort key.
 */
export function peakSortKey(peak: {
  prominence?: number | undefined
  ele?: number | undefined
}): number {
  const finite = (n: number | undefined) => (n !== undefined && Number.isFinite(n) ? n : 0)
  const prominence = Math.min(Math.max(finite(peak.prominence), 0), SORT_PROMINENCE_MAX)
  const ele = Math.min(Math.max(finite(peak.ele), 0) / SORT_ELEVATION_STEP, SORT_ELEVATION_MAX)
  return 0 - (Math.floor(ele) * 512 + Math.floor(prominence / SORT_PROMINENCE_STEP))
}

/** A tag read as a number, 0 when it is missing or not a number. */
const tagNumber = (tag: string): ExpressionSpecification => ['to-number', ['get', tag], 0]

/** `peakSortKey` as a style expression, for `symbol-sort-key`. */
export function peakSortKeyExpression(): ExpressionSpecification {
  const prominence: ExpressionSpecification = [
    'min',
    ['max', tagNumber('prominence'), 0],
    SORT_PROMINENCE_MAX,
  ]
  const ele: ExpressionSpecification = [
    'min',
    ['/', ['max', tagNumber('ele'), 0], SORT_ELEVATION_STEP],
    SORT_ELEVATION_MAX,
  ]
  return [
    '-',
    0,
    ['+', ['*', ['floor', ele], 512], ['floor', ['/', prominence, SORT_PROMINENCE_STEP]]],
  ]
}

/**
 * The text of a peak label: the name, then the elevation on the line below in the mono font and
 * at 13 px, as "3143 m". A peak with no usable `ele` has the name only. Same rules as
 * `formatElevation`.
 */
export function peakTextField(): ExpressionSpecification {
  const ele = tagNumber('ele')
  return [
    'format',
    ['coalesce', ['get', 'name'], ''],
    {},
    [
      'case',
      ['all', ['>', ele, 0], ['<=', ele, MAX_ELEVATION]],
      ['concat', '\n', ['to-string', ['round', ele]], ' m'],
      '',
    ],
    {
      'text-font': ['literal', [ELEVATION_FONT]],
      'font-scale': PEAK_ELEVATION_SIZE / PEAK_NAME_SIZE,
    },
  ]
}
