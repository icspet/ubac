/**
 * The zoom bands of the labels (spec 002, FR-004) and the density limits of SC-003: one source for
 * the style, the tests and the build schema. The values are the ones Alex fixed in the tuning session
 * of T013 (2026-12-21). `ubac-muntanya.yml` repeats the zooms of `MUNTANYA_MIN_ZOOMS` as
 * `min_zoom`, and a test fails when the two files disagree.
 */

/** First zoom of each kind of place (the `place` and basemap `places` layers). */
export const PLACE_MIN_ZOOM = {
  city: 5,
  town: 8,
  village: 10,
  hamlet: 13,
  locality: 13,
} as const

/**
 * Below `untilZoom`, a city shows only when the Protomaps `min_zoom` of the place is `maxMinZoom`
 * or less: the big cities. Without it the Alps showed 45 cities at z6.5 for a limit of 20.
 */
export const MAJOR_CITY = { untilZoom: 7, maxMinZoom: 5 } as const

/**
 * Below `untilZoom`, a village shows only when its Protomaps `population_rank` (1 to 4 in the
 * Pyrenees, higher is bigger) is `minRank` or more. With every village at z10 the Pyrenees showed
 * 60 labels at z10.5 for a limit of 35 (Alex, T014, 2026-12-21). A pitched view (from
 * `PITCHED_FROM`) keeps every village, as Alex wants names far away there.
 */
export const MAJOR_VILLAGE = { untilZoom: 11, minRank: 4 } as const

/**
 * The farthest a place name shows from the camera, as MapLibre's `distance-from-camera` (1 at the
 * centre of the map, more towards the horizon of a pitched map). Past it, village names in the
 * plain filled a pitched view and were drawn over the ridges in front of them (SC-007). Peaks
 * have no such limit.
 */
export const PLACE_MAX_CAMERA_DISTANCE = 3

/**
 * First zoom of the peaks: the highest or most prominent, then most named peaks with an
 * elevation, then the rest.
 */
export const PEAK_MIN_ZOOM = { top: 10, most: 11, minor: 13 } as const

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
  /** Coloured, in Relief: from where a resort can be told from the next one. */
  'piste-grade': 10,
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
  // The outline starts where the name does, so that no name stands without its ice.
  glacier_area: [MOUNTAIN_MIN_ZOOM.glacier],
  place: [...new Set(Object.values(PLACE_MIN_ZOOM))].sort((a, b) => a - b),
  hut: [MOUNTAIN_MIN_ZOOM['alpine-hut'], MOUNTAIN_MIN_ZOOM['wilderness-hut']],
  ski_area: [MOUNTAIN_MIN_ZOOM['ski-area']],
  lift: [MOUNTAIN_MIN_ZOOM.lift],
  piste_grade: [MOUNTAIN_MIN_ZOOM['piste-grade']],
  piste: [MOUNTAIN_MIN_ZOOM.piste, MOUNTAIN_MIN_ZOOM['piste-name']],
}

export type Screen = 'desktop' | 'mobile'

/** Labels on a 1440 x 900 screen, by zoom: from `from` up to the next band (SC-003). */
const DESKTOP_LIMITS = [
  { from: 13, max: 80 },
  // 60 before T013: peaks and glaciers drew 61 to 74 here, and those are what the map is for.
  { from: 11, max: 75 },
  { from: 9, max: 35 },
] as const

/** The limit below z9, down to the minimum zoom of the map. */
const LOWEST_LIMIT = 20

/**
 * A pitched view shows the valley floor far behind the summits, so it gets its own limits, from
 * `PITCHED_FROM` degrees of pitch (Alex, T013, 2026-12-21): the Pyrenees view at pitch 62 drew
 * 138 labels on 1440 x 900.
 */
export const PITCHED_FROM = 45

const PITCHED_LIMITS = [
  { from: 11, max: 140 },
  { from: 0, max: 70 },
] as const

/**
 * The most labels a screen should show at `zoom` and `pitch`: the limit of SC-003, half of it on
 * a phone.
 */
export function maxLabels(zoom: number, screen: Screen, pitch = 0): number {
  const limits = pitch >= PITCHED_FROM ? PITCHED_LIMITS : DESKTOP_LIMITS
  const max = limits.find(({ from }) => zoom >= from)?.max ?? LOWEST_LIMIT
  return screen === 'mobile' ? Math.floor(max / 2) : max
}
