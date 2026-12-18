/**
 * Headless Chromium without a GPU sometimes fails to decode a DEM tile when many decode at
 * once. It hits the stock pmtiles hillshade source as well as ours, and the same tiles
 * decode cleanly in isolation, so it is the runner, not the app. See issue #29.
 */
const RUNNER_DECODE_ERROR = 'The source image could not be decoded.'

export function realErrors(messages: string[] | undefined): string[] {
  return (messages ?? []).filter((m) => !m.includes(RUNNER_DECODE_ERROR))
}
