/**
 * Zooms of the precomputed slope layer, decided in T026 (`specs/001-capa-pendents/validation.md`).
 * Confirmed by Alex on 2026-12-18.
 */

/**
 * Zmin: below this zoom the slope layer is hidden and the legend says "Zoom in to see slope"
 * (T029 sets it as the layer `minzoom`, T017 shows the message). At z10 the steepest-class
 * pyramid paints 2.7 to 3.8 times the real 45+ area on the measured blocks; at z9, 4.0 to 6.3.
 * A client constant: it can go down to SLOPE_PYRAMID_ZOOM without rebuilding the archives.
 */
export const SLOPE_MIN_ZOOM = 10

/**
 * Zp: the lowest level in the class archives, and the source `minzoom` (T029). Must equal
 * `PYRAMID_ZOOM` in `packages/slope-build/src/regions.ts`, which built the archives; a test there
 * checks it.
 */
export const SLOPE_PYRAMID_ZOOM = 8

/**
 * Deepest level of the class archives (slope computed on z13 DEM tiles); MapLibre overzooms above.
 * Here, with no imports, so that a worker can take a zoom without the archive reader.
 */
export const SLOPE_BASE_ZOOM = 13

/**
 * Finest slope tiles painted (spec 005, FR-006). The slope is that of z13 at every zoom: from there
 * to here its degrees are interpolated, and MapLibre overzooms above.
 */
export const SLOPE_FINEST_ZOOM = 15

/**
 * The DEM zoom the readout reads, whatever the map zoom: z13, the zoom the slope is computed at, so
 * the degrees shown fall in the class the map paints there (SC-009). Below z13 the map paints the
 * steepest class of the pixels under each pixel, which is never lower.
 */
export const READOUT_ZOOM = SLOPE_BASE_ZOOM
