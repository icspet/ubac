import type { ProfileColumn } from '../track/profile'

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
