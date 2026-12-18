/**
 * Headless Chromium without a GPU sometimes fails to decode a DEM tile when many decode at
 * once. It hits the stock pmtiles hillshade source as well as ours, and the same tiles
 * decode cleanly in isolation, so it is the runner, not the app. See issue #29.
 */
const RUNNER_DECODE_ERRORS = [
  'The source image could not be decoded.',
  // The same failure inside the slope protocol, which reports the tile instead of the cause.
  /Could not decode tile \d+\/\d+\/\d+/,
]

export function realErrors(messages: string[] | undefined): string[] {
  return (messages ?? []).filter(
    (m) => !RUNNER_DECODE_ERRORS.some((e) => (typeof e === 'string' ? m.includes(e) : e.test(m))),
  )
}
