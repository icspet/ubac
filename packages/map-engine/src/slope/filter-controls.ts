import { ASPECTS, type Aspect } from '../bulletin/read'
import type { Gaps } from '../unknown/ground'
import {
  aspectSector,
  DEFAULT_TERRAIN_FILTER,
  FLAT_SLOPE,
  isFlatOnly,
  type TerrainFilter,
} from './filter'
import { SLOPE_BASE_ZOOM, SLOPE_MIN_ZOOM } from './zooms'

/** The id of the filter's source and layer on the map. */
export const FILTER_LAYER = 'ubac-filter'

/**
 * Below this zoom a filter is not painted (spec 003, decision 4). Under z13 it is painted from the
 * slope classes, which are shown from the same zoom. They start at 30 degrees and so cannot guard a
 * maximum under it: such a filter is painted from z13 only.
 */
export function filterMinZoom({ slopeMax }: TerrainFilter): number {
  return slopeMax !== undefined && slopeMax < 30 ? SLOPE_BASE_ZOOM : SLOPE_MIN_ZOOM
}

/** The fixed slope limits of spec 003, decision 2. */
const SLOPE_LIMITS = [FLAT_SLOPE, 20, 25, 30, 35, 40, 45, 50] as const
/** The top of the maximum is open: one step above 45 keeps everything steeper. */
const SLOPE_CHOICES: Record<'slopeMin' | 'slopeMax', readonly (number | undefined)[]> = {
  slopeMin: [undefined, ...SLOPE_LIMITS],
  slopeMax: [...SLOPE_LIMITS.slice(0, -1), undefined],
}

const ELEVATION = { step: 100, lowest: 100, highest: 4800 }
/** Where the first press lands, so that nobody taps up from sea level. */
const ELEVATION_START = { elevationMin: 2000, elevationMax: 3000 }

export type FilterLimit = 'slopeMin' | 'slopeMax' | 'elevationMin' | 'elevationMax'

/** Whether the buttons can set a limit to this number: a link may ask for no other. */
export function allowsLimit(limit: FilterLimit, value: number): boolean {
  if (limit === 'slopeMin' || limit === 'slopeMax') return SLOPE_CHOICES[limit].includes(value)
  const { step, lowest, highest } = ELEVATION
  return value % step === 0 && value >= lowest && value <= highest
}

/** The filter with one limit moved one step, or null where it cannot move that way. */
export function stepFilter(
  filter: TerrainFilter,
  limit: FilterLimit,
  by: 1 | -1,
): TerrainFilter | null {
  const now = filter[limit]
  let next: number | undefined
  if (limit === 'slopeMin' || limit === 'slopeMax') {
    const choices = SLOPE_CHOICES[limit]
    const at = choices.indexOf(now) + by
    if (at < 0 || at >= choices.length) return null
    next = choices[at]
  } else {
    if (now === undefined) {
      next = ELEVATION_START[limit]
      const { elevationMin, elevationMax } = filter
      if (limit === 'elevationMin' && elevationMax !== undefined) {
        next = Math.min(next, elevationMax - ELEVATION.step)
      }
      if (limit === 'elevationMax' && elevationMin !== undefined) {
        next = Math.max(next, elevationMin + ELEVATION.step)
      }
    } else next = now + by * ELEVATION.step
    if (next < ELEVATION.lowest || next > ELEVATION.highest) next = undefined
  }
  const moved = { ...filter, [limit]: next }
  const [low, high] = limit.startsWith('slope')
    ? [moved.slopeMin, moved.slopeMax]
    : [moved.elevationMin, moved.elevationMax]
  return low !== undefined && high !== undefined && low >= high ? null : moved
}

export function toggleSector(filter: TerrainFilter, sector: Aspect): TerrainFilter {
  const sectors = ASPECTS.filter((a) => (a === sector) !== filter.sectors.includes(a))
  return { ...filter, sectors }
}

/**
 * Whether the filter is the "Flat" preset. It has no aspects: ground under `FLAT_SLOPE` has none, so
 * with one chosen nothing could match.
 */
export function isFlatPreset(filter: TerrainFilter): boolean {
  const { sectors, slopeMin, slopeMax } = filter
  return slopeMax === FLAT_SLOPE && slopeMin === undefined && sectors.length === 0
}

/** The preset on, or back to the default slope range. The elevation stays as set. */
export function toggleFlat(filter: TerrainFilter): TerrainFilter {
  if (!isFlatPreset(filter)) {
    return { ...filter, sectors: [], slopeMin: undefined, slopeMax: FLAT_SLOPE }
  }
  const { slopeMin, slopeMax } = DEFAULT_TERRAIN_FILTER
  return { ...filter, slopeMin, slopeMax }
}

export function slopeText({ slopeMin, slopeMax }: TerrainFilter): string {
  if (slopeMin === undefined) return slopeMax === undefined ? 'any slope' : `under ${slopeMax}°`
  return slopeMax === undefined ? `${slopeMin}° and over` : `${slopeMin}–${slopeMax}°`
}

export function elevationText({ elevationMin, elevationMax }: TerrainFilter): string {
  if (elevationMin === undefined) {
    return elevationMax === undefined ? 'any elevation' : `under ${elevationMax} m`
  }
  return elevationMax === undefined ? `from ${elevationMin} m` : `${elevationMin}–${elevationMax} m`
}

/** "NE 45°": the sector the filter puts the bearing in, and the bearing. */
export function formatAspect(degrees: number): string {
  const sector = aspectSector(degrees)
  return sector === null ? 'None' : `${sector} ${Math.round(degrees) % 360}°`
}

/** How many tiles of the view are in each state. A tile is counted once. */
export interface FilterTiles {
  loading: number
  noData: number
  failed: number
  /** Painted, with at least one pixel that matches. */
  matched: number
  /** Painted, with none. */
  unmatched: number
}

/** The view as the painted layer knows it. */
export interface FilterView {
  tiles?: FilterTiles | undefined
  /** Part of the view is too far to be painted: a tilted view. */
  distant?: boolean
  /** Part of the view is painted from under z13 (`filter-far.ts`). */
  estimate?: boolean
  /** Nothing can be painted here: no WebGL2, or its context keeps being lost. */
  unavailable?: boolean
  /** With `unavailable`: the code did not arrive, which is the network and not the device. */
  notLoaded?: boolean
}

/** What is said of ground painted from far out: which way the estimate errs, where it has one. */
function estimateText({ slopeMin, slopeMax }: Partial<TerrainFilter>): string {
  const said = 'From far out this is an estimate.'
  // A minimum past the last class marks all of it (`farLimits`).
  if (slopeMin !== undefined && slopeMin > 45) return `${said} Any ground from 45° counts.`
  if (slopeMax !== undefined) return `${said} Ground mixed with steeper ground is not marked.`
  // Under 30 the classes cannot say where the minimum is met: the smooth relief misses some.
  return slopeMin !== undefined && slopeMin < 30 ? `${said} Some matching ground is missing.` : said
}

/**
 * What the panel says about the view. Nothing without counts: no state is made up. With the filter,
 * a search that cannot match is told from one that found nothing.
 */
export function filterStatus(
  view: FilterView,
  zoomedOut: boolean,
  filter?: TerrainFilter,
  /** Of the whole view, with what a coarse tile is painted without (`unknown/ground.ts`). */
  gaps: Gaps | 'pending' = 'none',
): string[] {
  const { tiles, distant, estimate, unavailable } = view
  if (unavailable) {
    return [
      view.notLoaded
        ? 'The filter could not be loaded'
        : 'The filter cannot be shown on this device',
    ]
  }
  if (zoomedOut) return ['Zoom in to see the filter']
  if (!tiles) return []
  const { loading, noData, failed, matched, unmatched } = tiles
  const far = estimate ? [estimateText(filter ?? {})] : []
  if (loading > 0) return ['Loading', ...far]
  const said: string[] = []
  if (failed > 0) said.push('Part of the filter could not load')
  if (noData > 0 || gaps === 'part' || gaps === 'all') {
    const all = gaps === 'all' || (noData > 0 && failed + matched + unmatched === 0)
    said.push(all ? 'No slope data here yet' : 'No slope data for part of the view')
  }
  // With a tile that failed, what matches there is not known.
  if (failed === 0 && matched === 0 && unmatched > 0) {
    // Ground that is not painted may match: nothing is said of it.
    const never = filter !== undefined && isFlatOnly(filter) && filter.sectors.length > 0
    said.push(
      never
        ? 'Flat ground has no aspect'
        : // An estimate does not mark all that matches: only what is marked is spoken of.
          `Nothing ${estimate ? 'is marked ' : ''}${distant ? 'nearby' : 'in view'}${estimate ? '' : ' matches this filter'}`,
    )
  }
  if (distant) said.push('Distant ground is not filtered')
  return [...said, ...far]
}
