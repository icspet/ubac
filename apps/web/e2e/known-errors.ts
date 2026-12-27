import type { ConsoleMessage } from '@playwright/test'

/**
 * Headless Chromium without a GPU sometimes fails to decode a DEM tile when many decode at
 * once. It hits the stock pmtiles hillshade source as well as ours, and the same tiles
 * decode cleanly in isolation, so it is the runner, not the app. See issue #29.
 */
const RUNNER_DECODE_ERROR = 'The source image could not be decoded.'

/**
 * The committed mountain archive was built before glacier areas and graded pistes. The app takes
 * such an archive without a word (`isOlderMountainArchive`). To go with that when it is rebuilt.
 */
const OLDER_ARCHIVE = /^Source layer "(glacier_area|piste_grade)" does not exist on source/

export function realErrors(messages: string[] | undefined): string[] {
  return (messages ?? []).filter((m) => !m.includes(RUNNER_DECODE_ERROR) && !OLDER_ARCHIVE.test(m))
}

/**
 * Chromium logs every 4xx response to the console itself, and no page code can silence it. A
 * region with no slope archive answers 404, which the `ubac-slope` protocol reads as "no data"
 * (T029): expected, not an app error. Only that log is matched: the 404 must come from
 * `/slope-data/`, so a 404 on any other URL still fails the tests. Users see the same line in
 * devtools, once per region without an archive per page load (the source never asks again).
 * T031 kept the request rather than add a list of built regions: see PR #104.
 */
export function isMissingSlopeArchive(msg: ConsoleMessage): boolean {
  return msg.location().url.includes('/slope-data/') && msg.text().includes('status of 404')
}

/**
 * The same for the label archives (spec 002, FR-011): a missing `/basemap-data/` archive answers
 * 404, the app carries on without labels, and Chromium still logs the failed request itself.
 */
export function isMissingLabelArchive(msg: ConsoleMessage): boolean {
  return msg.location().url.includes('/basemap-data/') && msg.text().includes('status of 404')
}

/**
 * The same for the forest archives of the winter view (spec 019): a region with no archive answers
 * 404, and the winter map is not drawn there.
 */
export function isMissingForestArchive(msg: ConsoleMessage): boolean {
  return msg.location().url.includes('/forest-data/') && msg.text().includes('status of 404')
}

/** A 404 on any archive folder the app reads and tolerates missing: slope, labels or forest. */
export function isMissingArchive(msg: ConsoleMessage): boolean {
  return isMissingSlopeArchive(msg) || isMissingLabelArchive(msg) || isMissingForestArchive(msg)
}
