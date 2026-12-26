import { PAINTED_FROM, type ProfileColumn } from '../track/profile'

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

/**
 * Metres gone down from the start to a distance along the line. The columns are coarser than the
 * profile's own count, so theirs is stretched to end at its total. Null once a part has no
 * elevation: what it goes down there is not known.
 */
export function dropAlong(
  columns: readonly ProfileColumn[],
  total: number | null,
): (metres: number) => number | null {
  let down = 0
  let last: number | null | undefined
  const drops = columns.map(({ elevation }) => {
    if (elevation === null || last === null) last = null
    else {
      down += Math.max(0, (last ?? elevation) - elevation)
      last = elevation
    }
    return last === null ? null : down
  })
  return (metres) => {
    if (total === null) return null
    const at = columns.findIndex((column) => metres < column.to)
    const drop = drops.at(at)
    if (drop === null || drop === undefined) return null
    return down > 0 ? (drop / down) * total : 0
  }
}
