/**
 * The zoom bands of the labels (spec 002, FR-004) and the density limits of SC-003: one source for
 * the style, the tests and the build schema. The values are the provisional bands; T013 fixes them
 * with Alex in the app. `ubac-muntanya.yml` repeats the zooms of `MUNTANYA_MIN_ZOOMS` as
 * `min_zoom`, and a test fails when the two files disagree.
 */

/** First zoom of each kind of place (the `place` and basemap `places` layers). */
export const PLACE_MIN_ZOOM = {
  city: 5,
  town: 8,
  village: 10,
  hamlet: 12,
  locality: 13,
} as const

/**
 * First zoom of the peaks: the highest or most prominent, then most named peaks with an
 * elevation, then the rest.
 */
export const PEAK_MIN_ZOOM = { top: 9, most: 11, minor: 13 } as const

/** First zoom of the lines and water of the basemap (FR-007). */
export const BASEMAP_MIN_ZOOM = {
  water: 8,
  river: 10,
  majorRoad: 9,
  mediumRoad: 11,
  minorRoad: 12,
  track: 12,
} as const

/**
 * First zoom of the other mountain names, the lifts and the pistes (FR-004, FR-007, FR-022). A
 * name drawn along a line (valley, lift, piste) is its own class, so it can start later than the
 * line. Each key is the class part of the layer id, `mountain-<class>-<region>`.
 */
export const MOUNTAIN_MIN_ZOOM = {
  range: 9,
  valley: 11,
  glacier: 11,
  'ski-area': 11,
  'alpine-hut': 11,
  'wilderness-hut': 12,
  hamlet: PLACE_MIN_ZOOM.hamlet,
  locality: PLACE_MIN_ZOOM.locality,
  pass: 13,
  lift: 13,
  'lift-name': 13,
  piste: 13,
  'piste-name': 14,
} as const

export type MountainClass = keyof typeof MOUNTAIN_MIN_ZOOM

/** The `min_zoom` values each layer of `ubac-muntanya.yml` uses, sorted. */
export const MUNTANYA_MIN_ZOOMS: Readonly<Record<string, readonly number[]>> = {
  peak: [PEAK_MIN_ZOOM.top, PEAK_MIN_ZOOM.most, PEAK_MIN_ZOOM.minor],
  pass: [MOUNTAIN_MIN_ZOOM.pass],
  range: [MOUNTAIN_MIN_ZOOM.range],
  valley: [MOUNTAIN_MIN_ZOOM.valley],
  glacier: [MOUNTAIN_MIN_ZOOM.glacier],
  place: [...new Set(Object.values(PLACE_MIN_ZOOM))].sort((a, b) => a - b),
  hut: [MOUNTAIN_MIN_ZOOM['alpine-hut'], MOUNTAIN_MIN_ZOOM['wilderness-hut']],
  ski_area: [MOUNTAIN_MIN_ZOOM['ski-area']],
  lift: [MOUNTAIN_MIN_ZOOM.lift],
  piste: [MOUNTAIN_MIN_ZOOM.piste, MOUNTAIN_MIN_ZOOM['piste-name']],
}

export type Screen = 'desktop' | 'mobile'

/** Labels on a 1440 x 900 screen, by zoom: from `from` up to the next band (SC-003). */
const DESKTOP_LIMITS = [
  { from: 13, max: 80 },
  { from: 11, max: 60 },
  { from: 9, max: 35 },
] as const

/** The limit below z9, down to the minimum zoom of the map. */
const LOWEST_LIMIT = 20

/** The most labels a screen should show at `zoom`: the limit of SC-003, half of it on a phone. */
export function maxLabels(zoom: number, screen: Screen): number {
  const max = DESKTOP_LIMITS.find(({ from }) => zoom >= from)?.max ?? LOWEST_LIMIT
  return screen === 'mobile' ? Math.floor(max / 2) : max
}
