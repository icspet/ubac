import { metresBetween } from './line'
import type { TrackLines, TrackPosition } from './track-layer'

/** A change of elevation counts once it passes this from the last extreme: GPS noise does not. */
export const CLIMB_THRESHOLD = 5

export interface Climb {
  /** Metres gained and lost; null when no two elevations in a row are known. */
  ascent: number | null
  descent: number | null
  highest: number | null
  lowest: number | null
}

/**
 * Ascent, descent and extremes of runs of elevations. Each run is continuous ground: nothing is
 * counted from one run to the next, or across a missing elevation.
 */
export function climb(runs: (number | undefined)[][]): Climb {
  let ascent = 0
  let descent = 0
  let highest = -Infinity
  let lowest = Infinity
  let compared = false
  for (const run of runs) {
    let pivot: number | undefined
    // 1 going up, -1 going down, 0 until the first change that counts.
    let going = 0
    for (const e of run) {
      if (e === undefined) {
        pivot = undefined
        going = 0
        continue
      }
      highest = Math.max(highest, e)
      lowest = Math.min(lowest, e)
      if (pivot === undefined) {
        pivot = e
        continue
      }
      compared = true
      const change = e - pivot
      const onward = going !== 0 && change * going > 0
      if (!onward && Math.abs(change) < CLIMB_THRESHOLD) continue
      if (change > 0) ascent += change
      else descent -= change
      going = Math.sign(change)
      pivot = e
    }
  }
  return highest === -Infinity
    ? { ascent: null, descent: null, highest: null, lowest: null }
    : {
        ascent: compared ? ascent : null,
        descent: compared ? descent : null,
        highest,
        lowest,
      }
}

/**
 * The line with the elevations missing between two known ones filled in by distance, inside each
 * segment. Those with nothing to interpolate towards stay missing.
 */
export function interpolateElevations(lines: TrackLines): TrackLines {
  return lines.map((line) => {
    if (line.every((p) => p[2] !== undefined)) return line
    const out = [...line]
    let known = -1
    let distance = 0
    const along = line.map((p, i) => {
      if (i > 0) distance += metresBetween(line[i - 1] as TrackPosition, p)
      return distance
    })
    for (let i = 0; i < line.length; i++) {
      const to = line[i]?.[2]
      if (to === undefined) continue
      const from = line[known]?.[2]
      if (from !== undefined && i > known + 1) {
        const span = (along[i] as number) - (along[known] as number)
        for (let k = known + 1; k < i; k++) {
          const t = span > 0 ? ((along[k] as number) - (along[known] as number)) / span : 0
          const [lng, lat] = line[k] as TrackPosition
          out[k] = [lng, lat, from + (to - from) * t]
        }
      }
      known = i
    }
    return out
  })
}
