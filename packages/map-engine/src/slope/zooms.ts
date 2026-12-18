/**
 * Zooms of the precomputed slope layer, decided in T026 (`specs/001-capa-pendents/validation.md`).
 * PENDING ALEX CONFIRMATION: both values are the T026 recommendation until Alex confirms them.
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
