/** What the time between frames says about how smooth the last seconds were. */
export interface FrameStats {
  fps: number
  /** Milliseconds between two frames. */
  median: number
  p95: number
  worst: number
}

/** `times` are the moments of the frames, in milliseconds, oldest first. */
export function frameStats(times: readonly number[]): FrameStats | undefined {
  const gaps = times.slice(1).map((time, i) => time - (times[i] as number))
  const total = gaps.reduce((sum, gap) => sum + gap, 0)
  if (total <= 0) return undefined
  gaps.sort((a, b) => a - b)
  const at = (share: number) =>
    gaps[Math.min(gaps.length - 1, Math.floor(gaps.length * share))] as number
  return {
    fps: (1000 * gaps.length) / total,
    median: at(0.5),
    p95: at(0.95),
    worst: gaps.at(-1) as number,
  }
}

/**
 * Takes out what is older than `spanMs` before the last moment, less the one that the span begins
 * after: without it, a stop longer than the span would not show.
 */
export function dropOld(times: number[], spanMs: number): void {
  const from = (times.at(-1) ?? 0) - spanMs
  while (times.length > 2 && (times[1] as number) < from) times.shift()
}
