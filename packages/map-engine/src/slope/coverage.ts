/** Screen points of the ground in view, for what asks about it point by point. */

/** Pixels kept between the top sample row and the horizon, as MapLibre's `getBounds` does. */
const HORIZON_MARGIN = 3
/** Same limits as MapLibre's mercator horizon, so the sky stays above the top row. */
const HORIZON_SOFT = 0.85
const MAX_HORIZON_ANGLE = 89.25

const rad = (deg: number) => (deg * Math.PI) / 180

/**
 * Screen points `[x, y]` to check for slope coverage: the centre, the four corners, the edge
 * midpoints and two more along the top (far) edge, eleven in all. When the sky shows (a high
 * pitch), the top row is the one just under the horizon, like MapLibre's `getBounds`: above it
 * `unproject` returns points behind the camera, which would pass for ground with no slope data.
 * `fovDeg` is the vertical field of view.
 */
export function viewSamplePoints(
  width: number,
  height: number,
  pitchDeg: number,
  fovDeg: number,
): [number, number][] {
  const toCentre = height / 2 / Math.tan(rad(fovDeg) / 2)
  const horizon =
    toCentre *
    Math.min(
      Math.tan(rad(90 - pitchDeg)) * HORIZON_SOFT,
      Math.tan(rad(MAX_HORIZON_ANGLE - pitchDeg)),
    )
  const top = Math.max(0, height / 2 - horizon) + HORIZON_MARGIN
  const middle = (top + height) / 2
  return [
    [width / 2, height / 2],
    [0, top],
    [width / 4, top],
    [width / 2, top],
    [(3 * width) / 4, top],
    [width, top],
    [0, middle],
    [width, middle],
    [0, height],
    [width / 2, height],
    [width, height],
  ]
}
