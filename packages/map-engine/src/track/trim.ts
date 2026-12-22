import { between, lineLength, metresBetween } from './line'
import type { TrackLines, TrackPosition } from './track-layer'

/**
 * The line without its first `start` metres and its last `end` metres, cutting between points.
 * The original is never changed; segments left without a second point are dropped.
 */
export function trimLines(lines: TrackLines, start: number, end: number): TrackLines {
  const to = lineLength(lines) - end
  if (start <= 0 && end <= 0) return lines.map((line) => [...line])
  const out: TrackLines = []
  let travelled = 0
  for (const line of lines) {
    const kept: TrackPosition[] = []
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1] as TrackPosition
      const b = line[i] as TrackPosition
      const length = metresBetween(a, b)
      const from = travelled
      travelled += length
      // Wholly before or after what is kept.
      if (travelled <= start || from >= to) continue
      const enter = Math.max(0, start - from)
      const leave = Math.min(length, to - from)
      if (leave - enter <= 0) continue
      if (kept.length === 0) kept.push(enter > 0 ? between(a, b, enter / length) : a)
      kept.push(leave < length ? between(a, b, leave / length) : b)
    }
    if (kept.length > 1) out.push(kept)
  }
  return out
}
