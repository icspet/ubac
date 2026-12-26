/** The steep stretches of a line on the map, and those with no data (spec 004, FR-015). */
import { type SlopeClass, slopeClass } from '../slope/classify'
import { between, lineLength, metresBetween } from './line'
import { PAINTED_FROM, type ProfileColumn } from './profile'
import type { TrackLines, TrackPosition } from './track-layer'

/** Null is no data, also where a part could not be read and the rest is under 30°; 0 is under 30°. */
export const columnClass = ({
  slope,
  incomplete,
}: Pick<ProfileColumn, 'slope' | 'incomplete'>): SlopeClass | 0 | null =>
  slope === null || (incomplete && slope < PAINTED_FROM) ? null : (slopeClass(slope) ?? 0)

export interface SteepMark {
  slope: SlopeClass | null
  line: TrackPosition[]
}

/**
 * `drawn` is the line as the map draws it, a curve; `measured`, the same segments as the profile
 * measures them. Their lengths differ a little: a distance is the profile's.
 */
export function steepMarks(
  drawn: TrackLines,
  measured: TrackLines,
  columns: readonly ProfileColumn[],
): SteepMark[] {
  const marks: SteepMark[] = []
  let k = 0
  let metres = 0
  drawn.forEach((line, segment) => {
    const first = line[0]
    const own = lineLength([line])
    if (!first || own === 0) return
    const start = metres
    const length = lineLength([measured[segment] ?? line])
    const scale = length / own
    let mark: SteepMark | null = null
    /** Goes on to this place, which is in the column `k`. */
    const reach = (from: TrackPosition, to: TrackPosition) => {
      const slope = columnClass(columns[k] ?? { slope: null, incomplete: true })
      if (slope === 0) {
        mark = null
        return
      }
      if (mark?.slope !== slope) {
        mark = { slope, line: [from] }
        marks.push(mark)
      }
      mark.line.push(to)
    }
    let along = 0
    let here = first
    for (const next of line.slice(1)) {
      const step = metresBetween(here, next)
      const [a, from] = [here, along]
      along += step
      // The column that holds the place before, and each one that ends before the next place.
      for (; k < columns.length - 1; k++) {
        const edge = ((columns[k] as ProfileColumn).to - start) / scale
        if (edge >= along) break
        if (edge <= from) continue
        const cut = between(a, next, (edge - from) / step)
        reach(here, cut)
        here = cut
      }
      reach(here, next)
      here = next
    }
    metres = start + length
  })
  return marks
}
