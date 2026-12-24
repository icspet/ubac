/** `@ubac/map-engine/track`: kept out of the root entry, so the app loads it with the first file. */

export { CURVE_AMOUNT, curveLines, GPX_MAX_DEVIATION } from './curve'
export {
  addPoint,
  clear,
  correctPoint,
  type Drawing,
  drawnLines,
  EMPTY_DRAWING,
  movePoint,
  undo,
} from './draw'
export { hasElevation } from './line'
export { GpxError, type GpxErrorReason, MAX_GPX_BYTES, type Track } from './parse-gpx'
export { cameraForTrack, type Inset } from './track-camera'
export {
  removeTrack,
  showTrack,
  TRACK_SOURCE,
  type TrackLines,
  type TrackPosition,
} from './track-layer'
export { clampTrim, MIN_TRIMMED, TRIM_STEP, trimLines } from './trim'
export { GPX_TYPE, gpxFileName } from './write-gpx'
