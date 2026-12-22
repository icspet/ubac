/** `@ubac/map-engine/track`: kept out of the root entry, so the app loads it with the first file. */

export {
  addPoint,
  clear,
  type Drawing,
  drawnLines,
  EMPTY_DRAWING,
  movePoint,
  undo,
} from './draw'
export { GpxError, type GpxErrorReason, MAX_GPX_BYTES, type Track } from './parse-gpx'
export { cameraForTrack, type Inset } from './track-camera'
export {
  removeTrack,
  showTrack,
  TRACK_SOURCE,
  type TrackLines,
  type TrackPosition,
} from './track-layer'
export { trimLines } from './trim'
