/** What the ground under a line is like, in a few figures (spec 004, FR-014). */
import type { Aspect } from '../bulletin/read'
import { aspectSector } from '../slope/filter'
import type { PointReading } from '../slope/point'
import { PAINTED_FROM, type ProfileColumn, type Sample } from './profile'

export type GroundReading = Pick<PointReading, 'slope'> & { aspect?: number | null }

export interface LineTerrain {
  /** Metres of the line on ground of 30° or more, and of 35° or more, as far as it could be read. */
  over30: number
  over35: number
  /** Metres that could be read: the rest could be steeper. */
  known: number
  /** Where most of the ground that falls some way faces, and its share of it, 0 to 1. */
  faces: { aspect: Aspect; share: number } | null
}

/**
 * Adds up the stretches between one sample and the next. A stretch is as steep as the steeper of its
 * ends, so that it never reads gentler than what was read there. With an end missing it is known only
 * if the other is steep.
 */
export function terrainAlong(
  samples: readonly Sample[],
  readings: readonly (GroundReading | undefined)[],
): LineTerrain {
  const terrain: LineTerrain = { over30: 0, over35: 0, known: 0, faces: null }
  const facing = new Map<Aspect, number>()
  for (let i = 1; i < samples.length; i++) {
    const [before, here] = [samples[i - 1] as Sample, samples[i] as Sample]
    if (before.segment !== here.segment) continue
    const metres = here.distance - before.distance
    const ends = [readings[i - 1], readings[i]]
    const slopes = ends.flatMap((end) => (end?.slope == null ? [] : [end.slope]))
    const steepest = Math.max(...slopes)
    if (slopes.length < 2 && !(steepest >= PAINTED_FROM)) continue
    terrain.known += metres
    if (steepest >= PAINTED_FROM) terrain.over30 += metres
    if (steepest >= 35) terrain.over35 += metres
    for (const end of ends) {
      const sector = end?.aspect == null ? null : aspectSector(end.aspect)
      if (sector) facing.set(sector, (facing.get(sector) ?? 0) + metres / 2)
    }
  }
  const all = [...facing.values()].reduce((sum, metres) => sum + metres, 0)
  for (const [aspect, metres] of facing) {
    if (metres / all > (terrain.faces?.share ?? 0)) terrain.faces = { aspect, share: metres / all }
  }
  return terrain
}

/**
 * The column a stretch of the line is told by, from `from` to `to` metres along it: the steepest it
 * touches, so that a figure held for some frames never reads gentler than the ground they cross.
 * Null is no data: a part could not be read, and what was read is under 30°. `incomplete`: a part
 * could not be read, and could be steeper.
 */
export function steepestColumn(
  columns: readonly ProfileColumn[],
  from: number,
  to: number,
): (ProfileColumn & { slope: number }) | null {
  let steepest: (ProfileColumn & { slope: number }) | null = null
  let missing = false
  for (const column of columns) {
    if (column.to < from || column.from > to) continue
    const { slope } = column
    if (slope === null || column.incomplete) missing = true
    if (slope !== null && (!steepest || slope > steepest.slope)) steepest = { ...column, slope }
  }
  if (!steepest || (missing && steepest.slope < PAINTED_FROM)) return null
  return { ...steepest, incomplete: missing }
}
