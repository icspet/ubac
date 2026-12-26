import { PAINTED_FROM, type ProfileColumn } from '../track/profile'

/**
 * The column a stretch of the line is told by, from `from` to `to` metres along it: the steepest it
 * touches, so that a figure held for some frames never reads gentler than the ground they cross.
 * Null is no data: a part could not be read, and what was read is under 30°.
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
  return missing && steepest && steepest.slope < PAINTED_FROM ? null : steepest
}
