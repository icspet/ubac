/** The figures of a line as they are written, on screen and on the pictures taken of it. */
import { formatSlope } from '../slope/point'

/** Always in kilometres, so the figure does not change width while moving along a line. */
export const formatKm = (metres: number) => `${(metres / 1000).toFixed(2)} km`

/** "850 m", "4.42 km". */
export function formatDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : formatKm(metres)
}

/** What the panel and the card say of a line read in part (constitution I). */
export const TERRAIN_FAILED = 'Some terrain data could not be loaded.'
export const TERRAIN_GAP = 'No terrain data for part of the line: the chart is hatched there.'
export const FILE_ELEVATION_GAP =
  'No elevation for part of the line: ascent and descent leave it out.'
export const TERRAIN_ELEVATION_GAP = 'Ascent and descent leave out the part with no data.'

/** "48.0° at 0.25 km", with "≥" where a part with no data could be steeper. */
export const steepestText = (s: { slope: number; incomplete: boolean; distance: number }) =>
  `${s.incomplete ? '≥ ' : ''}${formatSlope(s.slope)}° at ${formatKm(s.distance)}`
