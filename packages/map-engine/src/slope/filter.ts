import { ASPECTS, type Aspect } from '../bulletin/read'

/**
 * What the terrain filter asks for. A condition left empty does not filter. Both ranges take the
 * minimum and leave out the maximum, as the slope classes do: 30 to 35 is exactly class 30, and
 * no maximum keeps everything steeper or higher.
 */
export interface TerrainFilter {
  /** Aspects kept. None chosen: every aspect, and ground with no aspect too. */
  sectors: readonly Aspect[]
  slopeMin?: number | undefined
  slopeMax?: number | undefined
  /** Metres above sea level. */
  elevationMin?: number | undefined
  elevationMax?: number | undefined
}

/** The filter as it is when first opened. */
export const DEFAULT_TERRAIN_FILTER: TerrainFilter = { sectors: [], slopeMin: 30, slopeMax: 45 }

/**
 * Ground under this many degrees is what the filter calls flat (spec 003, decision 3). It is the
 * lowest of the slope limits (`filter-controls.ts`). This module stays free of the data readers:
 * the worker imports it.
 */
export const FLAT_SLOPE = 5

/** Whether the filter marks flat ground and nothing steeper, whatever else it asks. */
export function isFlatOnly({ slopeMax }: TerrainFilter): boolean {
  return slopeMax !== undefined && slopeMax <= FLAT_SLOPE
}

/**
 * The sector of a bearing in degrees: eight of 45, centred on N, NE and so on, so N runs from
 * 337.5 to 22.5 across zero. A bearing on a boundary belongs to the next sector clockwise: 22.5
 * is NE and 337.5 is N. NaN, ground with no aspect, has no sector.
 */
export function aspectSector(degrees: number): Aspect | null {
  if (Number.isNaN(degrees)) return null
  return ASPECTS[Math.floor((degrees + 22.5) / 45) % ASPECTS.length] ?? null
}

export type FilterMatch = 'match' | 'no-match' | 'no-data'

/**
 * Whether one pixel passes the filter. Elevation in metres, slope and aspect in degrees, as
 * `tileTerrain` gives them. A NaN elevation or slope is no data: never a match, and told apart
 * from ground that does not match.
 */
export function matchTerrain(
  filter: TerrainFilter,
  elevation: number,
  slope: number,
  aspect: number,
): FilterMatch {
  if (Number.isNaN(elevation) || Number.isNaN(slope)) return 'no-data'
  const { sectors, slopeMin, slopeMax, elevationMin, elevationMax } = filter
  if (slopeMin !== undefined && slope < slopeMin) return 'no-match'
  if (slopeMax !== undefined && slope >= slopeMax) return 'no-match'
  if (elevationMin !== undefined && elevation < elevationMin) return 'no-match'
  if (elevationMax !== undefined && elevation >= elevationMax) return 'no-match'
  if (sectors.length > 0) {
    const sector = aspectSector(aspect)
    if (sector === null || !sectors.includes(sector)) return 'no-match'
  }
  return 'match'
}
