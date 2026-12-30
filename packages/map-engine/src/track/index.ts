/** `@ubac/map-engine/track`: kept out of the root entry, so the app loads it with the first file. */

export { CURVE_AMOUNT, curveLines, GPX_MAX_DEVIATION } from './curve'
export {
  type Answer,
  addPoint,
  answerStretch,
  clear,
  correctPoint,
  type Dashing,
  type Drawing,
  drawnLine,
  EMPTY_DRAWING,
  type Line,
  movePoint,
  type PathStretch,
  pendingStretches,
  retryStretches,
  type StraightReason,
  straightReasons,
  undo,
} from './draw'
export { type DrawnGround, linesOfColumns, type TopView, viewFromTop } from './from-the-top'
export { hasElevation, metresBetween } from './line'
export {
  cleanName,
  LINK_MAX_METRES,
  LINK_MAX_NAME,
  type LineToLink,
  type LinkedLine,
  type LinkResult,
  readLink,
} from './link'
export { GpxError, type GpxErrorReason, MAX_GPX_BYTES, type Track } from './parse-gpx'
export { columnClass, type SteepMark, steepMarks } from './steep'
export { backInRoom, cameraForTrack, type Inset } from './track-camera'
export {
  removeTrack,
  showTrack,
  TRACK_SOURCE,
  type TrackLines,
  type TrackPosition,
} from './track-layer'
export { clampTrim, MIN_TRIMMED, TRIM_STEP, trimLines } from './trim'
export { GPX_TYPE, gpxFileName } from './write-gpx'
